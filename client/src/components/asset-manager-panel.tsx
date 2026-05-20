import { useState, useCallback, useRef, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Upload,
  Image,
  FileType,
  FileJson,
  File,
  MoreVertical,
  Trash2,
  Copy,
  Pencil,
  FolderInput,
  ChevronDown,
  ChevronRight,
  X,
  Check,
  Loader2,
} from "lucide-react";
import type { GeneratedFile } from "@shared/schema";

const ASSET_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp",
  "woff", "woff2", "ttf", "otf", "eot",
  "json", "csv",
]);

const IMAGE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp",
]);

const FONT_EXTENSIONS = new Set([
  "woff", "woff2", "ttf", "otf", "eot",
]);

const DATA_EXTENSIONS = new Set([
  "json", "csv",
]);

const ACCEPTED_UPLOAD_TYPES = [
  "image/png", "image/jpeg", "image/svg+xml", "image/webp", "image/gif",
  "font/woff2", "font/woff", "font/ttf", "font/otf",
  "application/json", "text/csv",
].join(",");

function getExtension(path: string): string {
  return path.split(".").pop()?.toLowerCase() || "";
}

export function isAssetFile(path: string): boolean {
  return ASSET_EXTENSIONS.has(getExtension(path));
}

function isImageAsset(path: string): boolean {
  return IMAGE_EXTENSIONS.has(getExtension(path));
}

function getAssetCategory(path: string): "image" | "font" | "data" | "other" {
  const ext = getExtension(path);
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (FONT_EXTENSIONS.has(ext)) return "font";
  if (DATA_EXTENSIONS.has(ext)) return "data";
  return "other";
}

function getAssetIcon(path: string) {
  const category = getAssetCategory(path);
  const iconClass = "h-4 w-4 flex-shrink-0";
  switch (category) {
    case "image":
      return <Image className={`${iconClass} text-emerald-400`} />;
    case "font":
      return <FileType className={`${iconClass} text-purple-400`} />;
    case "data":
      return <FileJson className={`${iconClass} text-orange-400`} />;
    default:
      return <File className={`${iconClass} text-muted-foreground`} />;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimateBase64Size(content: string): number {
  const base64Match = content.match(/^data:[^;]+;base64,/);
  if (base64Match) {
    const base64Part = content.slice(base64Match[0].length);
    return Math.floor(base64Part.length * 0.75);
  }
  return new Blob([content]).size;
}

function getImageDimensionsFromDataUrl(dataUrl: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!dataUrl.startsWith("data:image/")) {
      resolve(null);
      return;
    }
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function detectBundlerType(files: GeneratedFile[]): "vite" | "webpack" | "nextjs" | "generic" {
  for (const f of files) {
    if (f.path.includes("vite.config") || f.path.includes("vite.config.ts") || f.path.includes("vite.config.js")) return "vite";
    if (f.path.includes("next.config") || f.path.includes("next.config.ts") || f.path.includes("next.config.js")) return "nextjs";
    if (f.path.includes("webpack.config")) return "webpack";
  }
  return "vite";
}

function buildImportPath(assetPath: string, files: GeneratedFile[]): string {
  const normalized = assetPath.startsWith("/") ? assetPath.slice(1) : assetPath;
  const bundler = detectBundlerType(files);

  switch (bundler) {
    case "nextjs":
      if (normalized.startsWith("public/")) {
        const publicPath = normalized.replace(/^public\//, "/");
        return `// Next.js public asset\nconst assetUrl = '${publicPath}';`;
      }
      return `import assetUrl from '@/${normalized}';`;
    case "webpack":
      return `import assetUrl from './${normalized}';`;
    case "vite":
    default:
      return `import assetUrl from './${normalized}';`;
  }
}

interface AssetManagerPanelProps {
  files: GeneratedFile[];
  projectId: string;
  onCreateFile?: (path: string, content: string) => void;
  onDeleteFile?: (path: string) => void;
  onSelectFile?: (file: GeneratedFile) => void;
  onUpsertFile?: (path: string, content: string) => void;
}

interface AssetMeta {
  file: GeneratedFile;
  category: "image" | "font" | "data" | "other";
  size: number;
  dimensions: { width: number; height: number } | null;
}

export function AssetManagerPanel({
  files,
  projectId,
  onCreateFile,
  onDeleteFile,
  onSelectFile,
  onUpsertFile,
}: AssetManagerPanelProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [dimensionsCache, setDimensionsCache] = useState<Record<string, { width: number; height: number } | null>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const assets = useMemo(() => {
    return files
      .filter(f => isAssetFile(f.path))
      .map(f => ({
        file: f,
        category: getAssetCategory(f.path),
        size: estimateBase64Size(f.content),
        dimensions: dimensionsCache[f.path] ?? null,
      } as AssetMeta));
  }, [files, dimensionsCache]);

  const assetCount = assets.length;

  const loadDimensions = useCallback(async (path: string, content: string) => {
    if (dimensionsCache[path] !== undefined) return;
    if (!isImageAsset(path)) return;
    const dims = await getImageDimensionsFromDataUrl(content);
    setDimensionsCache(prev => ({ ...prev, [path]: dims }));
  }, [dimensionsCache]);

  const canUpload = !!(onUpsertFile || onCreateFile);

  const handleUploadFiles = useCallback(async (fileList: FileList | File[]) => {
    const saveFn = onUpsertFile || onCreateFile;
    if (!saveFn) return;
    setIsUploading(true);

    const fileArray = Array.from(fileList);
    for (const file of fileArray) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      if (!ASSET_EXTENSIONS.has(ext)) continue;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const assetPath = `assets/${file.name}`;
      saveFn(assetPath, dataUrl);
    }

    setIsUploading(false);
  }, [onUpsertFile, onCreateFile]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files);
    }
  }, [handleUploadFiles]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleUploadFiles(e.target.files);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [handleUploadFiles]);

  const handleCopyImportPath = useCallback((path: string) => {
    const importStatement = buildImportPath(path, files);
    navigator.clipboard.writeText(importStatement);
  }, [files]);

  const handleStartRename = useCallback((path: string) => {
    const name = path.split("/").pop() || "";
    setRenamingPath(path);
    setRenameValue(name);
  }, []);

  const handleConfirmRename = useCallback(() => {
    if (!renamingPath || !renameValue.trim() || !onCreateFile || !onDeleteFile) return;

    const oldFile = files.find(f => f.path === renamingPath);
    if (!oldFile) return;

    const dir = renamingPath.includes("/")
      ? renamingPath.substring(0, renamingPath.lastIndexOf("/") + 1)
      : "";
    const newPath = dir + renameValue.trim();

    if (newPath === renamingPath) {
      setRenamingPath(null);
      return;
    }

    onCreateFile(newPath, oldFile.content);

    setTimeout(() => {
      onDeleteFile(renamingPath);
    }, 100);

    setRenamingPath(null);
  }, [renamingPath, renameValue, files, onCreateFile, onDeleteFile]);

  const handleCancelRename = useCallback(() => {
    setRenamingPath(null);
  }, []);

  const handleMoveAsset = useCallback((path: string) => {
    if (!onCreateFile || !onDeleteFile) return;

    const fileName = path.split("/").pop() || path;
    const currentDir = path.includes("/")
      ? path.substring(0, path.lastIndexOf("/"))
      : "";

    const promptMessage = `Move "${fileName}" to which directory? (e.g., assets/images)`;
    const input = window.prompt(promptMessage, currentDir || "assets");
    if (input === null) return;

    const normalizedDir = input.trim().replace(/^\/+|\/+$/g, "");
    const newPath = normalizedDir ? `${normalizedDir}/${fileName}` : fileName;

    if (newPath === path) return;

    const target = files.find(f => f.path === path);
    if (!target) return;

    onCreateFile(newPath, target.content);
    setTimeout(() => {
      onDeleteFile(path);
    }, 100);
  }, [files, onCreateFile, onDeleteFile]);

  return (
    <div className="border-t">
      <button
        className="flex items-center justify-between w-full px-3 py-2 hover:bg-accent/50 transition-colors duration-200"
        onClick={() => setIsExpanded(!isExpanded)}
        data-testid="button-toggle-assets"
      >
        <div className="flex items-center gap-1.5">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
          )}
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Assets</span>
          {assetCount > 0 && (
            <Badge variant="secondary" className="text-xs h-4 px-1.5 min-w-[1.25rem] flex items-center justify-center">
              {assetCount}
            </Badge>
          )}
        </div>
        {canUpload && (
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            data-testid="button-upload-asset"
          >
            <Upload className="h-3 w-3" />
          </Button>
        )}
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_UPLOAD_TYPES}
        multiple
        className="hidden"
        onChange={handleInputChange}
        data-testid="input-asset-upload"
      />

      {isExpanded && (
        <div className="px-2 pb-2 space-y-2">
          {canUpload && (
            <div
              className={`flex flex-col items-center justify-center gap-1.5 p-4 border border-dashed rounded-xl cursor-pointer transition-colors duration-200 ${
                isDragOver ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/50"
              }`}
              onClick={() => fileInputRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              data-testid="dropzone-asset-upload"
            >
              {isUploading ? (
                <Loader2 className="h-5 w-5 text-muted-foreground animate-spin" />
              ) : (
                <Upload className="h-5 w-5 text-muted-foreground" />
              )}
              <p className="text-xs text-muted-foreground text-center">
                {isUploading ? "Uploading..." : "Drop files or click to upload"}
              </p>
              <p className="text-xs text-muted-foreground/60 text-center">
                Images, fonts, JSON, CSV
              </p>
            </div>
          )}

          {assets.length === 0 && !canUpload && (
            <p className="text-xs text-muted-foreground text-center py-3">No assets</p>
          )}

          {assets.length > 0 && (
            <div className="space-y-0.5">
              {assets.map((asset) => (
                <AssetItem
                  key={asset.file.path}
                  asset={asset}
                  isRenaming={renamingPath === asset.file.path}
                  renameValue={renameValue}
                  onRenameValueChange={setRenameValue}
                  onStartRename={handleStartRename}
                  onConfirmRename={handleConfirmRename}
                  onCancelRename={handleCancelRename}
                  onCopyImportPath={handleCopyImportPath}
                  onMove={canUpload ? handleMoveAsset : undefined}
                  onDelete={onDeleteFile}
                  onSelect={onSelectFile}
                  onLoadDimensions={loadDimensions}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface AssetItemProps {
  asset: AssetMeta;
  isRenaming: boolean;
  renameValue: string;
  onRenameValueChange: (value: string) => void;
  onStartRename: (path: string) => void;
  onConfirmRename: () => void;
  onCancelRename: () => void;
  onCopyImportPath: (path: string) => void;
  onMove?: (path: string) => void;
  onDelete?: (path: string) => void;
  onSelect?: (file: GeneratedFile) => void;
  onLoadDimensions: (path: string, content: string) => void;
}

function AssetItem({
  asset,
  isRenaming,
  renameValue,
  onRenameValueChange,
  onStartRename,
  onConfirmRename,
  onCancelRename,
  onCopyImportPath,
  onMove,
  onDelete,
  onSelect,
  onLoadDimensions,
}: AssetItemProps) {
  const { file, category, size } = asset;
  const fileName = file.path.split("/").pop() || file.path;
  const isImage = category === "image";

  const thumbnailRef = useCallback((node: HTMLImageElement | null) => {
    if (node && isImage) {
      onLoadDimensions(file.path, file.content);
    }
  }, [file.path, file.content, isImage, onLoadDimensions]);

  if (isRenaming) {
    return (
      <div className="flex items-center gap-1 py-1 px-2">
        <Input
          value={renameValue}
          onChange={(e) => onRenameValueChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onConfirmRename();
            if (e.key === "Escape") onCancelRename();
          }}
          className="h-6 text-xs flex-1"
          autoFocus
          data-testid="input-rename-asset"
        />
        <Button size="icon" variant="ghost" className="h-5 w-5" onClick={onConfirmRename} data-testid="button-confirm-rename">
          <Check className="h-3 w-3" />
        </Button>
        <Button size="icon" variant="ghost" className="h-5 w-5" onClick={onCancelRename} data-testid="button-cancel-rename">
          <X className="h-3 w-3" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 py-1.5 px-2 rounded-sm cursor-pointer group hover-elevate"
      onClick={() => onSelect?.(file)}
      data-testid={`asset-item-${file.path.replace(/\//g, '-')}`}
    >
      {isImage && file.content.startsWith("data:") ? (
        <img
          ref={thumbnailRef}
          src={file.content}
          alt={fileName}
          className="h-8 w-8 rounded object-cover border border-border flex-shrink-0"
          data-testid={`asset-thumbnail-${file.path.replace(/\//g, '-')}`}
        />
      ) : (
        <div className="h-8 w-8 rounded border border-border flex items-center justify-center flex-shrink-0 bg-muted/30">
          {getAssetIcon(file.path)}
        </div>
      )}

      <div className="flex-1 min-w-0">
        <p className="text-xs truncate">{fileName}</p>
        <p className="text-xs text-muted-foreground">
          {formatFileSize(size)}
          {asset.dimensions && ` · ${asset.dimensions.width}×${asset.dimensions.height}`}
        </p>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
            data-testid={`asset-menu-${file.path.replace(/\//g, '-')}`}
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onCopyImportPath(file.path);
            }}
            data-testid="menu-copy-import"
          >
            <Copy className="h-3.5 w-3.5 mr-2" />
            Copy import path
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              onStartRename(file.path);
            }}
            data-testid="menu-rename-asset"
          >
            <Pencil className="h-3.5 w-3.5 mr-2" />
            Rename
          </DropdownMenuItem>
          {onMove && (
            <DropdownMenuItem
              onClick={(e) => {
                e.stopPropagation();
                onMove(file.path);
              }}
              data-testid="menu-move-asset"
            >
              <FolderInput className="h-3.5 w-3.5 mr-2" />
              Move to subdirectory
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {onDelete && (
            <DropdownMenuItem
              onClick={(e) => {
                e.stopPropagation();
                onDelete(file.path);
              }}
              className="text-destructive"
              data-testid="menu-delete-asset"
            >
              <Trash2 className="h-3.5 w-3.5 mr-2" />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function getAssetListForPrompt(files: GeneratedFile[]): string | null {
  const assetFiles = files.filter(f => isAssetFile(f.path));
  if (assetFiles.length === 0) return null;

  const lines = assetFiles.map(f => {
    const category = getAssetCategory(f.path);
    return `- ${f.path} (${category})`;
  });

  return `\n\n## AVAILABLE PROJECT ASSETS\nThe following static assets are available in the project. Reference them using relative imports (e.g., import logo from './assets/logo.png'):\n${lines.join("\n")}`;
}
