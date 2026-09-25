import { PREVIEW_CSP_META } from "../preview/preview-csp";
import { useState, useRef } from "react";
import {
  Check,
  Trash2,
  Loader2,
  Wand2,
  ArrowUpFromLine,
  Smartphone,
  Tablet,
  Monitor,
  RefreshCw,
  GripVertical,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { DesignCanvasFrame } from "@shared/schema";

interface CanvasFrameProps {
  frame: DesignCanvasFrame;
  onGenerate: (prompt: string) => void;
  onApprove: () => void;
  onDelete: () => void;
  onUpdate: (updates: Partial<Pick<DesignCanvasFrame, "label" | "posX" | "posY" | "width" | "height">>) => void;
  onPromoteDesign: (code: string) => void;
  onDragStart: (offsetX: number, offsetY: number) => void;
  isGenerating: boolean;
  isPromoting: boolean;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  empty: { bg: "bg-muted/50", text: "text-muted-foreground", label: "Empty" },
  generating: { bg: "bg-blue-500/10", text: "text-blue-500", label: "Generating" },
  ready: { bg: "bg-green-500/10", text: "text-green-600", label: "Ready" },
  approved: { bg: "bg-primary/10", text: "text-primary", label: "Approved" },
  failed: { bg: "bg-red-500/10", text: "text-red-500", label: "Failed" },
};

const VIEWPORT_ICONS: Record<string, typeof Monitor> = {
  mobile: Smartphone,
  tablet: Tablet,
  desktop: Monitor,
};

export function CanvasFrame({
  frame,
  onGenerate,
  onApprove,
  onDelete,
  onUpdate,
  onPromoteDesign,
  onDragStart,
  isGenerating,
  isPromoting,
}: CanvasFrameProps) {
  const [prompt, setPrompt] = useState(frame.prompt || "");
  const [isEditing, setIsEditing] = useState(false);
  const [editLabel, setEditLabel] = useState(frame.label);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const status = STATUS_STYLES[frame.status] || STATUS_STYLES.empty;
  const ViewportIcon = VIEWPORT_ICONS[frame.viewportSize] || Monitor;

  const handleGenerate = () => {
    if (prompt.trim()) {
      onGenerate(prompt.trim());
    }
  };

  const handleLabelSave = () => {
    if (editLabel.trim() && editLabel !== frame.label) {
      onUpdate({ label: editLabel.trim() });
    }
    setIsEditing(false);
  };

  const handleDragStart = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = (e.currentTarget as HTMLElement).closest("[data-frame-root]");
    if (el) {
      const rect = el.getBoundingClientRect();
      onDragStart(e.clientX - rect.left, e.clientY - rect.top);
    } else {
      onDragStart(0, 0);
    }
  };

  return (
    <div
      data-frame-root="true"
      className="absolute group"
      style={{
        left: frame.posX,
        top: frame.posY,
        width: frame.width,
      }}
      data-testid={`canvas-frame-${frame.id}`}
    >
      <div className="rounded-2xl border border-border/60 bg-card shadow-lg overflow-hidden transition-shadow duration-200 hover:shadow-xl">
        <div className="flex items-center justify-between px-2.5 py-1.5 bg-muted/40 border-b border-border/30">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <div
              className="cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-muted"
              onMouseDown={handleDragStart}
              data-testid={`drag-handle-${frame.id}`}
            >
              <GripVertical className="h-3 w-3 text-muted-foreground/50" />
            </div>

            <ViewportIcon className="h-3 w-3 text-muted-foreground/60 shrink-0" />

            {isEditing ? (
              <Input
                className="h-5 text-xs px-1 py-0 border-0 bg-transparent focus-visible:ring-0"
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                onBlur={handleLabelSave}
                onKeyDown={(e) => e.key === "Enter" && handleLabelSave()}
                autoFocus
                data-testid={`input-frame-label-${frame.id}`}
              />
            ) : (
              <span
                className="text-xs font-medium truncate cursor-pointer hover:text-primary transition-colors duration-200"
                onClick={() => { setIsEditing(true); setEditLabel(frame.label); }}
                data-testid={`text-frame-label-${frame.id}`}
              >
                {frame.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Badge variant="outline" className={`text-[10px] px-1.5 py-0 h-4 ${status.bg} ${status.text} border-0`}>
              {isGenerating ? "Generating" : status.label}
            </Badge>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                  onClick={(e) => { e.stopPropagation(); onDelete(); }}
                  data-testid={`button-delete-frame-${frame.id}`}
                >
                  <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Delete frame</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div
          className="relative bg-white dark:bg-zinc-900"
          style={{ height: frame.height }}
        >
          {isGenerating && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm z-10">
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-xs text-muted-foreground">Generating design...</span>
              </div>
            </div>
          )}

          {frame.status === "failed" && frame.error && (
            <div className="absolute inset-0 flex items-center justify-center bg-red-50/50 dark:bg-red-950/20 p-4">
              <div className="text-center">
                <AlertCircle className="h-5 w-5 mx-auto mb-2 text-red-500" />
                <p className="text-xs text-red-600 dark:text-red-400 mb-2">{frame.error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 text-xs gap-1"
                  onClick={() => onGenerate(prompt || frame.label)}
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </Button>
              </div>
            </div>
          )}

          {frame.generatedCode && frame.status !== "failed" ? (
            <iframe
              ref={iframeRef}
              srcDoc={`${PREVIEW_CSP_META}${frame.generatedCode}`}
              className="w-full h-full border-0"
              sandbox=""
              title={frame.label}
              data-testid={`iframe-frame-${frame.id}`}
            />
          ) : !isGenerating && frame.status === "empty" ? (
            <div className="flex items-center justify-center h-full text-center p-4">
              <div>
                <Monitor className="h-6 w-6 mx-auto mb-2 text-muted-foreground/30" />
                <p className="text-xs text-muted-foreground/60">
                  Enter a prompt below to generate a design
                </p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-2.5 py-2 border-t border-border/30 space-y-2">
          <div className="flex gap-1.5">
            <Input
              placeholder="Describe the design..."
              className="h-7 text-xs flex-1"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleGenerate()}
              disabled={isGenerating}
              data-testid={`input-frame-prompt-${frame.id}`}
            />
            <Button
              size="sm"
              className="h-7 px-2.5 gap-1"
              onClick={handleGenerate}
              disabled={isGenerating || !prompt.trim()}
              data-testid={`button-generate-frame-${frame.id}`}
            >
              {isGenerating ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : frame.generatedCode ? (
                <RefreshCw className="h-3 w-3" />
              ) : (
                <Wand2 className="h-3 w-3" />
              )}
              <span className="text-xs">{frame.generatedCode ? "Refine" : "Generate"}</span>
            </Button>
          </div>

          {frame.generatedCode && frame.status !== "failed" && (
            <div className="flex gap-1.5">
              {frame.status !== "approved" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-6 text-xs gap-1"
                  onClick={onApprove}
                  data-testid={`button-approve-frame-${frame.id}`}
                >
                  <Check className="h-3 w-3" />
                  Approve
                </Button>
              )}
              {frame.status === "approved" && (
                <Button
                  size="sm"
                  className="flex-1 h-6 text-xs gap-1"
                  onClick={() => onPromoteDesign(frame.generatedCode!)}
                  disabled={isPromoting}
                  data-testid={`button-use-design-${frame.id}`}
                >
                  {isPromoting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <ArrowUpFromLine className="h-3 w-3" />
                  )}
                  Use this design
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
