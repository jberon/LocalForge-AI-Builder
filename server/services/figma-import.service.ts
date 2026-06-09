import { BaseService, ManagedMap } from "../lib/base-service";
import { lazyService } from "../lib/lazy-service";

interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface FigmaNode {
  id: string;
  name: string;
  type: string;
  children?: FigmaNode[];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  fills?: Array<{ type: string; color?: FigmaColor; opacity?: number }>;
  strokes?: Array<{ type: string; color?: FigmaColor }>;
  strokeWeight?: number;
  cornerRadius?: number;
  rectangleCornerRadii?: number[];
  characters?: string;
  style?: {
    fontFamily?: string;
    fontWeight?: number;
    fontSize?: number;
    lineHeightPx?: number;
    letterSpacing?: number;
    textAlignHorizontal?: string;
    textAlignVertical?: string;
  };
  layoutMode?: string;
  itemSpacing?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  primaryAxisAlignItems?: string;
  counterAxisAlignItems?: string;
  constraints?: { horizontal: string; vertical: string };
  opacity?: number;
  effects?: Array<{ type: string; radius?: number; offset?: { x: number; y: number }; color?: FigmaColor }>;
}

interface FigmaFileResponse {
  name: string;
  document: FigmaNode;
  components: Record<string, { name: string; description: string }>;
  styles: Record<string, { name: string; styleType: string; description: string }>;
}

interface FigmaNodesResponse {
  name: string;
  nodes: Record<string, { document: FigmaNode }>;
}

interface FigmaImageResponse {
  images: Record<string, string>;
}

interface FramePrompt {
  frameName: string;
  prompt: string;
}

export interface FigmaImportResult {
  id: string;
  fileName: string;
  frameNames: string[];
  structuredPrompt: string;
  framePrompts: FramePrompt[];
  previewImageUrl?: string;
  nodeTree: ExtractedNode[];
  colors: string[];
  fonts: string[];
  status: "fetching" | "extracted" | "error";
  error?: string;
  createdAt: Date;
}

interface ExtractedNode {
  name: string;
  type: string;
  text?: string;
  layout?: string;
  spacing?: number;
  padding?: { top: number; right: number; bottom: number; left: number };
  alignment?: { main: string; cross: string };
  size?: { width: number; height: number };
  colors?: string[];
  font?: { family: string; size: number; weight: number };
  cornerRadius?: number;
  opacity?: number;
  children?: ExtractedNode[];
}

function rgbaToHex(c: FigmaColor): string {
  const toHex = (n: number) => Math.round(n * 255).toString(16).padStart(2, "0");
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

function parseFigmaUrl(url: string): { fileKey: string; nodeId?: string } | null {
  const fileMatch = url.match(/figma\.com\/(?:file|design)\/([a-zA-Z0-9]+)/);
  if (!fileMatch) return null;
  const fileKey = fileMatch[1];

  const nodeMatch = url.match(/node-id=([^&]+)/);
  const nodeId = nodeMatch ? decodeURIComponent(nodeMatch[1]) : undefined;

  return { fileKey, nodeId };
}

class FigmaImportService extends BaseService {
  private static instance: FigmaImportService;
  private imports: ManagedMap<string, FigmaImportResult>;

  private constructor() {
    super("FigmaImportService");
    this.imports = this.createManagedMap<string, FigmaImportResult>({ maxSize: 100, strategy: "lru" });
  }

  static getInstance(): FigmaImportService {
    if (!FigmaImportService.instance) {
      FigmaImportService.instance = new FigmaImportService();
    }
    return FigmaImportService.instance;
  }

  parseUrl(url: string): { fileKey: string; nodeId?: string } | null {
    return parseFigmaUrl(url);
  }

  async fetchDesign(
    figmaUrl: string,
    accessToken: string
  ): Promise<FigmaImportResult> {
    const id = `figma_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const parsed = parseFigmaUrl(figmaUrl);
    if (!parsed) {
      const result: FigmaImportResult = {
        id,
        fileName: "",
        frameNames: [],
        framePrompts: [],
        structuredPrompt: "",
        nodeTree: [],
        colors: [],
        fonts: [],
        status: "error",
        error: "Invalid Figma URL. Use a link like https://www.figma.com/file/XXXX/...",
        createdAt: new Date(),
      };
      this.imports.set(id, result);
      return result;
    }

    const { fileKey, nodeId } = parsed;
    this.log("Fetching Figma design", { fileKey, nodeId });

    try {
      const fileUrl = nodeId
        ? `https://api.figma.com/v1/files/${fileKey}/nodes?ids=${encodeURIComponent(nodeId)}`
        : `https://api.figma.com/v1/files/${fileKey}`;

      const fileRes = await fetch(fileUrl, {
        headers: { "X-FIGMA-TOKEN": accessToken },
      });

      if (!fileRes.ok) {
        const errText = await fileRes.text().catch(() => "Unknown error");
        let friendlyError = `Figma API error (${fileRes.status})`;
        if (fileRes.status === 403 || fileRes.status === 401) {
          friendlyError = "Invalid or expired Figma access token. Check your token in Settings.";
        } else if (fileRes.status === 404) {
          friendlyError = "Figma file not found. Check the URL and make sure you have access.";
        }
        throw new Error(friendlyError);
      }

      const fileData: FigmaFileResponse | FigmaNodesResponse = await fileRes.json();

      let rootNode: FigmaNode | undefined;
      let fileName: string;

      if (nodeId && "nodes" in fileData && fileData.nodes) {
        const nodesMap = fileData.nodes;
        const nodeEntry = nodesMap[nodeId] || Object.values(nodesMap)[0];
        rootNode = nodeEntry?.document;
        fileName = fileData.name || rootNode?.name || "Figma Frame";
      } else if ("document" in fileData) {
        rootNode = fileData.document;
        fileName = fileData.name || "Figma File";
      } else {
        fileName = "Figma File";
      }

      if (!rootNode) {
        throw new Error("Could not find the specified frame in this Figma file.");
      }

      const colorsSet = new Set<string>();
      const fontsSet = new Set<string>();
      const frameNames: string[] = [];

      const nodeTree = this.extractNodeTree(rootNode, colorsSet, fontsSet, frameNames, 0);

      let previewImageUrl: string | undefined;
      try {
        const imageNodeId = nodeId || this.findFirstFrame(rootNode)?.id;
        if (imageNodeId) {
          const imgRes = await fetch(
            `https://api.figma.com/v1/images/${fileKey}?ids=${encodeURIComponent(imageNodeId)}&format=png&scale=2`,
            { headers: { "X-FIGMA-TOKEN": accessToken } }
          );
          if (imgRes.ok) {
            const imgData = (await imgRes.json()) as FigmaImageResponse;
            previewImageUrl = imgData.images?.[imageNodeId] || undefined;
          }
        }
      } catch (e) {
        this.logWarn("Failed to fetch preview image", { error: String(e) });
      }

      const colors = Array.from(colorsSet);
      const fonts = Array.from(fontsSet);

      const structuredPrompt = this.buildStructuredPrompt(
        fileName,
        nodeTree,
        colors,
        fonts,
        frameNames
      );

      const framePrompts = this.buildFramePrompts(rootNode, colors, fonts);

      const result: FigmaImportResult = {
        id,
        fileName,
        frameNames,
        structuredPrompt,
        framePrompts,
        previewImageUrl,
        nodeTree: Array.isArray(nodeTree) ? nodeTree : [nodeTree],
        colors,
        fonts,
        status: "extracted",
        createdAt: new Date(),
      };

      this.imports.set(id, result);
      this.log("Figma design extracted", {
        id,
        fileName,
        frames: frameNames.length,
        framePrompts: framePrompts.length,
        colors: colors.length,
        fonts: fonts.length,
      });

      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to fetch Figma design";
      const result: FigmaImportResult = {
        id,
        fileName: "",
        frameNames: [],
        structuredPrompt: "",
        framePrompts: [],
        nodeTree: [],
        colors: [],
        fonts: [],
        status: "error",
        error: message,
        createdAt: new Date(),
      };
      this.imports.set(id, result);
      this.logWarn("Figma import failed", { error: message });
      return result;
    }
  }

  private findFirstFrame(node: FigmaNode): FigmaNode | null {
    if (node.type === "FRAME" || node.type === "COMPONENT") return node;
    if (node.children) {
      for (const child of node.children) {
        const found = this.findFirstFrame(child);
        if (found) return found;
      }
    }
    return null;
  }

  private extractNodeTree(
    node: FigmaNode,
    colors: Set<string>,
    fonts: Set<string>,
    frameNames: string[],
    depth: number
  ): ExtractedNode {
    if (depth > 15) {
      return { name: node.name, type: node.type };
    }

    if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "COMPONENT_SET") {
      frameNames.push(node.name);
    }

    const extracted: ExtractedNode = {
      name: node.name,
      type: this.mapFigmaType(node.type),
    };

    if (node.characters) {
      extracted.text = node.characters;
    }

    if (node.layoutMode) {
      extracted.layout = node.layoutMode === "HORIZONTAL" ? "row" : "column";
    }
    if (node.itemSpacing !== undefined) {
      extracted.spacing = node.itemSpacing;
    }
    if (node.paddingTop !== undefined || node.paddingLeft !== undefined) {
      extracted.padding = {
        top: node.paddingTop || 0,
        right: node.paddingRight || 0,
        bottom: node.paddingBottom || 0,
        left: node.paddingLeft || 0,
      };
    }
    if (node.primaryAxisAlignItems || node.counterAxisAlignItems) {
      extracted.alignment = {
        main: this.mapAlignment(node.primaryAxisAlignItems),
        cross: this.mapAlignment(node.counterAxisAlignItems),
      };
    }

    if (node.absoluteBoundingBox) {
      extracted.size = {
        width: Math.round(node.absoluteBoundingBox.width),
        height: Math.round(node.absoluteBoundingBox.height),
      };
    }

    if (node.fills) {
      const solidFills = node.fills
        .filter((f) => f.type === "SOLID" && f.color)
        .map((f) => {
          const hex = rgbaToHex(f.color!);
          colors.add(hex);
          return hex;
        });
      if (solidFills.length > 0) {
        extracted.colors = solidFills;
      }
    }

    if (node.style?.fontFamily) {
      fonts.add(node.style.fontFamily);
      extracted.font = {
        family: node.style.fontFamily,
        size: node.style.fontSize || 14,
        weight: node.style.fontWeight || 400,
      };
    }

    if (node.cornerRadius !== undefined) {
      extracted.cornerRadius = node.cornerRadius;
    }
    if (node.opacity !== undefined && node.opacity < 1) {
      extracted.opacity = node.opacity;
    }

    if (node.children && node.children.length > 0) {
      extracted.children = node.children.map((child) =>
        this.extractNodeTree(child, colors, fonts, frameNames, depth + 1)
      );
    }

    return extracted;
  }

  private mapFigmaType(type: string): string {
    const map: Record<string, string> = {
      DOCUMENT: "document",
      CANVAS: "page",
      FRAME: "frame",
      GROUP: "group",
      COMPONENT: "component",
      COMPONENT_SET: "component-set",
      INSTANCE: "instance",
      TEXT: "text",
      RECTANGLE: "rectangle",
      ELLIPSE: "ellipse",
      LINE: "line",
      VECTOR: "vector",
      BOOLEAN_OPERATION: "shape",
      STAR: "shape",
      REGULAR_POLYGON: "shape",
      SLICE: "slice",
      SECTION: "section",
    };
    return map[type] || type.toLowerCase();
  }

  private mapAlignment(alignment?: string): string {
    if (!alignment) return "start";
    const map: Record<string, string> = {
      MIN: "start",
      CENTER: "center",
      MAX: "end",
      SPACE_BETWEEN: "space-between",
    };
    return map[alignment] || "start";
  }

  private buildStructuredPrompt(
    fileName: string,
    nodeTree: ExtractedNode,
    colors: string[],
    fonts: string[],
    frameNames: string[]
  ): string {
    const hierarchy = this.renderNodeHierarchy(nodeTree, 0);
    const colorPalette = colors.length > 0
      ? colors.map((c) => `  - ${c}`).join("\n")
      : "  (no colors extracted)";
    const fontList = fonts.length > 0
      ? fonts.map((f) => `  - ${f}`).join("\n")
      : "  (no fonts extracted)";
    const frameList = frameNames.length > 0
      ? frameNames.map((f) => `  - ${f}`).join("\n")
      : "  (single frame)";

    return `Generate a complete, production-ready React component that faithfully recreates the following Figma design. Use TypeScript, Tailwind CSS, and shadcn/ui components.

## Source
Figma file: "${fileName}"
Frames: ${frameNames.length || 1}
${frameList}

## Design Structure (from Figma API)
${hierarchy}

## Color Palette
${colorPalette}

Map these to the closest Tailwind CSS color utilities or CSS custom properties from the project's design system. Prefer using existing Tailwind classes (e.g., \`bg-primary\`, \`text-muted-foreground\`) over hard-coded hex values.

## Typography
${fontList}

Use the project's font stack (-apple-system, BlinkMacSystemFont, SF Pro, system-ui) and map font sizes to Tailwind's text scale (text-xs through text-4xl).

## Implementation Requirements
1. Use shadcn/ui components where appropriate: Button, Card, Input, Label, Badge, Separator, etc.
2. Use Tailwind CSS for all styling — no inline styles or hard-coded pixel values
3. Match the Figma layout using Flexbox/Grid via Tailwind (flex, grid, gap-*, items-*, justify-*)
4. Preserve spacing from the design using Tailwind spacing scale (p-*, m-*, gap-*)
5. Ensure the layout is fully responsive (mobile-first)
6. Follow accessibility best practices (proper ARIA labels, semantic HTML)
7. Add data-testid attributes to all interactive elements
8. Use lucide-react icons where appropriate
9. Preserve the text content exactly as shown in the design
10. Use rounded corners matching the design (rounded-sm through rounded-2xl)
11. Include proper TypeScript types for all props and state

Generate the complete component code with all necessary imports.`;
  }

  private renderNodeHierarchy(node: ExtractedNode, indent: number): string {
    const prefix = "  ".repeat(indent);
    const parts: string[] = [];

    let line = `${prefix}- **${node.type}** "${node.name}"`;

    const attrs: string[] = [];
    if (node.layout) attrs.push(`layout: ${node.layout}`);
    if (node.spacing !== undefined) attrs.push(`gap: ${node.spacing}px`);
    if (node.size) attrs.push(`${node.size.width}x${node.size.height}`);
    if (node.cornerRadius) attrs.push(`radius: ${node.cornerRadius}px`);
    if (node.colors && node.colors.length > 0) attrs.push(`fill: ${node.colors.join(", ")}`);
    if (node.font) attrs.push(`font: ${node.font.family} ${node.font.weight} ${node.font.size}px`);
    if (node.opacity !== undefined) attrs.push(`opacity: ${node.opacity}`);
    if (node.alignment) attrs.push(`align: ${node.alignment.main}/${node.alignment.cross}`);

    if (attrs.length > 0) {
      line += ` [${attrs.join("; ")}]`;
    }

    if (node.text) {
      line += ` → "${node.text.substring(0, 100)}${node.text.length > 100 ? "..." : ""}"`;
    }

    if (node.padding) {
      const { top, right, bottom, left } = node.padding;
      if (top || right || bottom || left) {
        line += ` padding(${top} ${right} ${bottom} ${left})`;
      }
    }

    parts.push(line);

    if (node.children && indent < 8) {
      for (const child of node.children) {
        parts.push(this.renderNodeHierarchy(child, indent + 1));
      }
    }

    return parts.join("\n");
  }

  private buildFramePrompts(
    rootNode: FigmaNode,
    colors: string[],
    fonts: string[]
  ): FramePrompt[] {
    const topLevelFrames = this.collectTopLevelFrames(rootNode);

    if (topLevelFrames.length <= 1) {
      return [];
    }

    return topLevelFrames.map((frame) => {
      const frameColors = new Set<string>();
      const frameFonts = new Set<string>();
      const frameNames: string[] = [];
      const extracted = this.extractNodeTree(frame, frameColors, frameFonts, frameNames, 0);

      const frameColorList = Array.from(frameColors);
      const frameFontList = Array.from(frameFonts);

      const prompt = this.buildStructuredPrompt(
        frame.name,
        extracted,
        frameColorList.length > 0 ? frameColorList : colors,
        frameFontList.length > 0 ? frameFontList : fonts,
        [frame.name]
      );

      return { frameName: frame.name, prompt };
    });
  }

  private collectTopLevelFrames(node: FigmaNode): FigmaNode[] {
    const frames: FigmaNode[] = [];
    if (!node.children) return frames;

    for (const child of node.children) {
      if (child.type === "FRAME" || child.type === "COMPONENT" || child.type === "COMPONENT_SET") {
        frames.push(child);
      } else if (child.type === "CANVAS" || child.type === "SECTION") {
        frames.push(...this.collectTopLevelFrames(child));
      }
    }

    return frames;
  }

  countNodes(nodes: ExtractedNode[]): number {
    let count = 0;
    for (const node of nodes) {
      count += 1;
      if (node.children) {
        count += this.countNodes(node.children);
      }
    }
    return count;
  }

  getImport(id: string): FigmaImportResult | null {
    return this.imports.get(id) || null;
  }

  destroy(): void {
    this.imports.clear();
    this.log("FigmaImportService destroyed");
  }
}

export const figmaImportService = lazyService(() => FigmaImportService.getInstance());
