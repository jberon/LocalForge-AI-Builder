import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../lib/base-service", () => {
  class MockManagedMap<K, V> extends Map<K, V> {
    constructor() { super(); }
    values() { return super.values(); }
  }

  class MockBaseService {
    constructor(_name: string) {}
    log(..._args: unknown[]) {}
    logWarn(..._args: unknown[]) {}
    createManagedMap() { return new MockManagedMap(); }
  }

  return {
    BaseService: MockBaseService,
    ManagedMap: MockManagedMap,
  };
});

vi.mock("../../lib/lazy-service", () => ({
  lazyService: (factory: () => unknown) => factory(),
}));

import { figmaImportService } from "../figma-import.service";

describe("FigmaImportService", () => {
  describe("parseUrl", () => {
    it("parses standard /file/ URL", () => {
      const result = figmaImportService.parseUrl("https://www.figma.com/file/abc123/MyDesign");
      expect(result).toEqual({ fileKey: "abc123", nodeId: undefined });
    });

    it("parses /design/ URL", () => {
      const result = figmaImportService.parseUrl("https://www.figma.com/design/xyz789/Another");
      expect(result).toEqual({ fileKey: "xyz789", nodeId: undefined });
    });

    it("parses URL with node-id", () => {
      const result = figmaImportService.parseUrl("https://www.figma.com/design/abc/Test?node-id=1%3A2");
      expect(result).toEqual({ fileKey: "abc", nodeId: "1:2" });
    });

    it("parses URL with node-id and extra params", () => {
      const result = figmaImportService.parseUrl("https://www.figma.com/file/key1/Name?node-id=10%3A25&t=abc123");
      expect(result).toEqual({ fileKey: "key1", nodeId: "10:25" });
    });

    it("returns null for non-Figma URL", () => {
      expect(figmaImportService.parseUrl("https://google.com")).toBeNull();
    });

    it("returns null for Figma URL without file path", () => {
      expect(figmaImportService.parseUrl("https://www.figma.com/community/plugin/123")).toBeNull();
    });

    it("returns null for empty string", () => {
      expect(figmaImportService.parseUrl("")).toBeNull();
    });
  });

  describe("countNodes", () => {
    it("counts a flat list", () => {
      expect(figmaImportService.countNodes([
        { name: "a", type: "text" },
        { name: "b", type: "text" },
      ])).toBe(2);
    });

    it("counts nested nodes recursively", () => {
      expect(figmaImportService.countNodes([
        {
          name: "frame",
          type: "frame",
          children: [
            { name: "text1", type: "text" },
            {
              name: "group",
              type: "group",
              children: [
                { name: "text2", type: "text" },
                { name: "text3", type: "text" },
              ],
            },
          ],
        },
      ])).toBe(5);
    });

    it("returns 0 for empty array", () => {
      expect(figmaImportService.countNodes([])).toBe(0);
    });
  });

  describe("fetchDesign", () => {
    beforeEach(() => {
      vi.stubGlobal("fetch", vi.fn());
    });

    it("returns error for invalid URL", async () => {
      const result = await figmaImportService.fetchDesign("not-a-url", "token");
      expect(result.status).toBe("error");
      expect(result.error).toContain("Invalid Figma URL");
    });

    it("returns error for 401 response", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: () => Promise.resolve("Unauthorized"),
      });
      vi.stubGlobal("fetch", mockFetch);

      const result = await figmaImportService.fetchDesign(
        "https://www.figma.com/file/abc123/Test",
        "bad_token"
      );
      expect(result.status).toBe("error");
      expect(result.error).toContain("access token");
    });

    it("returns error for 404 response", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        text: () => Promise.resolve("Not found"),
      });
      vi.stubGlobal("fetch", mockFetch);

      const result = await figmaImportService.fetchDesign(
        "https://www.figma.com/file/abc123/Test",
        "token"
      );
      expect(result.status).toBe("error");
      expect(result.error).toContain("not found");
    });

    it("extracts structure from a simple Figma file response", async () => {
      const figmaResponse = {
        name: "Test File",
        document: {
          id: "0:0",
          name: "Document",
          type: "DOCUMENT",
          children: [
            {
              id: "1:0",
              name: "Page 1",
              type: "CANVAS",
              children: [
                {
                  id: "2:0",
                  name: "HeroFrame",
                  type: "FRAME",
                  layoutMode: "VERTICAL",
                  itemSpacing: 16,
                  paddingTop: 24,
                  paddingRight: 24,
                  paddingBottom: 24,
                  paddingLeft: 24,
                  absoluteBoundingBox: { x: 0, y: 0, width: 1200, height: 800 },
                  fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
                  children: [
                    {
                      id: "3:0",
                      name: "Heading",
                      type: "TEXT",
                      characters: "Welcome to our site",
                      style: { fontFamily: "Inter", fontSize: 32, fontWeight: 700 },
                      absoluteBoundingBox: { x: 24, y: 24, width: 400, height: 40 },
                    },
                  ],
                },
              ],
            },
          ],
        },
        components: {},
        styles: {},
      };

      const mockFetch = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(figmaResponse),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ images: { "2:0": "https://example.com/preview.png" } }),
        });
      vi.stubGlobal("fetch", mockFetch);

      const result = await figmaImportService.fetchDesign(
        "https://www.figma.com/file/abc123/Test",
        "figd_valid_token"
      );

      expect(result.status).toBe("extracted");
      expect(result.fileName).toBe("Test File");
      expect(result.colors).toContain("#ffffff");
      expect(result.fonts).toContain("Inter");
      expect(result.frameNames).toContain("HeroFrame");
      expect(result.structuredPrompt).toContain("Tailwind CSS");
      expect(result.structuredPrompt).toContain("shadcn/ui");
      expect(result.structuredPrompt).toContain("Welcome to our site");
      expect(result.previewImageUrl).toBe("https://example.com/preview.png");
    });

    it("generates per-frame prompts for multi-frame designs", async () => {
      const figmaResponse = {
        name: "Multi Frame File",
        document: {
          id: "0:0",
          name: "Document",
          type: "DOCUMENT",
          children: [
            {
              id: "1:0",
              name: "Page 1",
              type: "CANVAS",
              children: [
                {
                  id: "2:0",
                  name: "Header",
                  type: "FRAME",
                  layoutMode: "HORIZONTAL",
                  absoluteBoundingBox: { x: 0, y: 0, width: 1200, height: 80 },
                  children: [
                    { id: "3:0", name: "Logo", type: "TEXT", characters: "Brand" },
                  ],
                },
                {
                  id: "4:0",
                  name: "Footer",
                  type: "FRAME",
                  layoutMode: "HORIZONTAL",
                  absoluteBoundingBox: { x: 0, y: 800, width: 1200, height: 200 },
                  children: [
                    { id: "5:0", name: "Copyright", type: "TEXT", characters: "2025 Brand Inc" },
                  ],
                },
              ],
            },
          ],
        },
        components: {},
        styles: {},
      };

      const mockFetch = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(figmaResponse),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ images: {} }),
        });
      vi.stubGlobal("fetch", mockFetch);

      const result = await figmaImportService.fetchDesign(
        "https://www.figma.com/file/multi/Test",
        "figd_token"
      );

      expect(result.status).toBe("extracted");
      expect(result.framePrompts).toHaveLength(2);
      expect(result.framePrompts[0].frameName).toBe("Header");
      expect(result.framePrompts[0].prompt).toContain("Header");
      expect(result.framePrompts[0].prompt).toContain("Tailwind CSS");
      expect(result.framePrompts[1].frameName).toBe("Footer");
      expect(result.framePrompts[1].prompt).toContain("Footer");
    });

    it("returns empty framePrompts for single-frame designs", async () => {
      const figmaResponse = {
        name: "Single Frame",
        document: {
          id: "0:0",
          name: "Document",
          type: "DOCUMENT",
          children: [
            {
              id: "1:0",
              name: "Page 1",
              type: "CANVAS",
              children: [
                {
                  id: "2:0",
                  name: "OnlyFrame",
                  type: "FRAME",
                  absoluteBoundingBox: { x: 0, y: 0, width: 800, height: 600 },
                  children: [],
                },
              ],
            },
          ],
        },
        components: {},
        styles: {},
      };

      const mockFetch = vi.fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(figmaResponse),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve({ images: {} }),
        });
      vi.stubGlobal("fetch", mockFetch);

      const result = await figmaImportService.fetchDesign(
        "https://www.figma.com/file/single/Test",
        "figd_token"
      );

      expect(result.status).toBe("extracted");
      expect(result.framePrompts).toHaveLength(0);
      expect(result.structuredPrompt).toContain("OnlyFrame");
    });
  });
});
