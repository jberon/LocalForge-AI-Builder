import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Send, Loader2, Mic, MicOff, Paperclip, Puzzle, ArrowUp, Paintbrush, ClipboardList, ListPlus, Pause, Play, X, GripVertical, Pencil, Check, ChevronDown, ChevronRight, AlertCircle, CheckCircle2 } from "lucide-react";
import type { DataModel } from "@shared/schema";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { useFileAttachments, type Attachment } from "@/hooks/use-file-attachments";
import { AttachmentPreview, DropZoneOverlay } from "../attachment-preview";
import { PlanBuildModeToggle, type AgentMode } from "../plan-build-mode-toggle";
import { DesignKeywordPicker, type DesignKeyword } from "../design-keyword-picker";
import { IntegrationsPanel, getEnabledIntegrationPrompt } from "../integrations-panel";
import { usePromptQueueSafe, type QueueItem, type BuildModeOverride } from "@/contexts/prompt-queue-context";
import { AnimatePresence, motion } from "framer-motion";
import { listItem, springs } from "@/lib/motion";
import { EmptyState } from "@/components/empty-state";

interface QueueStatus {
  pending: number;
  active: number;
  maxQueueSize?: number;
  utilizationPercent?: number;
  isOverloaded?: boolean;
  isFull?: boolean;
}

interface ChatInputFormProps {
  isLoading: boolean;
  onSendMessage: (content: string, dataModel?: DataModel, attachments?: Attachment[], temperature?: number) => void;
  queueStatus?: QueueStatus | null;
  agentMode?: AgentMode;
  onAgentModeChange?: (mode: AgentMode) => void;
  isModeDisabled?: boolean;
  isMobile: boolean;
  externalPrompt?: string;
  disabled?: boolean;
  onQueueTask?: (title: string, description?: string) => void;
  showQueueOption?: boolean;
  onPromptChange?: (text: string) => void;
}

export function ChatInputForm({
  isLoading,
  onSendMessage,
  queueStatus,
  agentMode = "build",
  onAgentModeChange,
  isModeDisabled = false,
  isMobile,
  externalPrompt,
  disabled = false,
  onQueueTask,
  showQueueOption = false,
  onPromptChange,
}: ChatInputFormProps) {
  const [input, setInput] = useState("");
  const [selectedKeywords, setSelectedKeywords] = useState<DesignKeyword[]>([]);
  const [showKeywords, setShowKeywords] = useState(false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [enabledIntegrations, setEnabledIntegrations] = useState<string[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (externalPrompt) {
      setInput(externalPrompt);
    }
  }, [externalPrompt]);

  useEffect(() => {
    onPromptChange?.(input);
  }, [input, onPromptChange]);

  const handleTranscript = useCallback((transcript: string) => {
    setInput((prev) => prev + (prev ? " " : "") + transcript);
  }, []);

  const { isListening, isSupported, toggleListening, error: speechError } = useSpeechRecognition(handleTranscript);

  const {
    attachments,
    error: attachmentError,
    isDragging,
    fileInputRef,
    removeAttachment,
    clearAttachments,
    openFilePicker,
    handleFileInputChange,
    dragHandlers,
    acceptString,
    hasAttachments,
  } = useFileAttachments();

  const handleToggleIntegration = useCallback((id: string) => {
    setEnabledIntegrations(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  }, []);

  const promptQueue = usePromptQueueSafe();
  const [queueExpanded, setQueueExpanded] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !hasAttachments) || disabled) return;

    let finalPrompt = input.trim();
    if (enabledIntegrations.length > 0) {
      const enhancement = getEnabledIntegrationPrompt(enabledIntegrations);
      if (enhancement) {
        finalPrompt += "\n\n" + enhancement;
      }
    }

    if (isLoading && promptQueue && finalPrompt) {
      const currentBuildMode = localStorage.getItem("localforge-build-mode") as "quick-fix" | "build" | "deep-build" | null;
      promptQueue.enqueue(finalPrompt, currentBuildMode);
      setInput("");
      clearAttachments();
      setQueueExpanded(true);
      return;
    }

    if (!isLoading) {
      onSendMessage(finalPrompt, undefined, attachments.length > 0 ? attachments : undefined);
      setInput("");
      clearAttachments();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit(e);
    } else if (e.key === "Escape") {
      e.preventDefault();
      textareaRef.current?.blur();
      setInput("");
    }
  };

  if (isMobile) {
    return (
      <div className="border-t bg-background" data-testid="mobile-chat-input">
        <div className="px-3 pt-2 pb-1">
          <form onSubmit={handleSubmit}>
            {hasAttachments && (
              <div className="mb-2">
                <AttachmentPreview
                  attachments={attachments}
                  onRemove={removeAttachment}
                  compact
                />
              </div>
            )}
            {showKeywords && (
              <div className="mb-3 p-3 rounded-xl border bg-muted/30 backdrop-blur-sm">
                <DesignKeywordPicker
                  selectedKeywords={selectedKeywords}
                  onKeywordsChange={setSelectedKeywords}
                  compact
                />
              </div>
            )}
            {showIntegrations && (
              <div className="mb-3">
                <IntegrationsPanel
                  enabledIntegrations={enabledIntegrations}
                  onToggle={handleToggleIntegration}
                  compact
                />
              </div>
            )}
            <div className="rounded-xl border bg-muted/30 overflow-visible" {...dragHandlers}>
              <DropZoneOverlay isDragging={isDragging} />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={acceptString}
                onChange={handleFileInputChange}
                className="hidden"
                data-testid="input-file-attachment"
              />
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Describe what you want to change..."
                className="resize-none border-0 bg-transparent text-sm focus-visible:ring-0 shadow-none min-h-[44px]"
                rows={2}
                disabled={disabled}
                data-testid="input-chat"
              />
              <div className="flex items-center justify-between px-2 pb-2">
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setShowIntegrations(!showIntegrations)}
                    disabled={disabled}
                    className={`toggle-elevate ${showIntegrations || enabledIntegrations.length > 0 ? "toggle-elevated" : ""}`}
                    data-testid="button-integrations"
                  >
                    <Puzzle className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => setShowKeywords(!showKeywords)}
                    disabled={disabled}
                    className={`toggle-elevate ${showKeywords || selectedKeywords.length > 0 ? "toggle-elevated" : ""}`}
                    data-testid="button-design-keywords"
                  >
                    <Paintbrush className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={openFilePicker}
                    disabled={disabled}
                    data-testid="button-attach-file"
                  >
                    <Paperclip className="h-4 w-4" />
                  </Button>
                  {isSupported && (
                    <Button
                      type="button"
                      size="icon"
                      variant={isListening ? "default" : "ghost"}
                      onClick={toggleListening}
                      disabled={disabled}
                      className={isListening ? "bg-red-500 animate-pulse" : ""}
                      data-testid="button-voice-input"
                    >
                      {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
                <Button
                  type="submit"
                  size="icon"
                  disabled={(!input.trim() && !hasAttachments) || disabled || queueStatus?.isFull}
                  className="rounded-full"
                  data-testid="button-send"
                >
                  {isLoading && input.trim() ? (
                    <ListPlus className="h-4 w-4" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
            {onAgentModeChange && (
              <div className="flex items-center justify-center gap-1 mt-2">
                <PlanBuildModeToggle
                  mode={agentMode}
                  onModeChange={onAgentModeChange}
                  disabled={isModeDisabled}
                />
              </div>
            )}
            {speechError && (
              <p className="text-sm text-destructive mt-1.5 text-center">{speechError}</p>
            )}
            {attachmentError && (
              <p className="text-sm text-destructive mt-1.5 text-center">{attachmentError}</p>
            )}
            {queueStatus?.isOverloaded && (
              <p className="text-sm text-amber-600 dark:text-amber-400 mt-1.5 text-center" data-testid="text-queue-warning">
                {queueStatus.isFull
                  ? "Queue is full - please wait"
                  : `Queue ${queueStatus.utilizationPercent}% full`}
              </p>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="max-w-3xl mx-auto p-4">
        <form onSubmit={handleSubmit}>
          {hasAttachments && (
            <div className="mb-3">
              <AttachmentPreview
                attachments={attachments}
                onRemove={removeAttachment}
                compact
              />
            </div>
          )}
          {showKeywords && (
            <div className="mb-3 p-3 rounded-xl border bg-muted/30 backdrop-blur-sm">
              <DesignKeywordPicker
                selectedKeywords={selectedKeywords}
                onKeywordsChange={setSelectedKeywords}
                compact
              />
            </div>
          )}
          {showIntegrations && (
            <div className="mb-3">
              <IntegrationsPanel
                enabledIntegrations={enabledIntegrations}
                onToggle={handleToggleIntegration}
                compact
              />
            </div>
          )}
          <div className="relative" {...dragHandlers}>
            <DropZoneOverlay isDragging={isDragging} />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={acceptString}
              onChange={handleFileInputChange}
              className="hidden"
              data-testid="input-file-attachment"
            />
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe what you want to change... (drop files here)"
              className="resize-none pr-32 text-sm"
              rows={3}
              disabled={disabled}
              data-testid="input-chat"
            />
            <div className="absolute right-2 bottom-2 flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setShowIntegrations(!showIntegrations)}
                disabled={disabled}
                className={`toggle-elevate ${showIntegrations || enabledIntegrations.length > 0 ? "toggle-elevated text-primary" : ""}`}
                data-testid="button-integrations"
                title="Add integrations"
              >
                <Puzzle className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setShowKeywords(!showKeywords)}
                disabled={disabled}
                className={`toggle-elevate ${showKeywords || selectedKeywords.length > 0 ? "toggle-elevated text-primary" : ""}`}
                data-testid="button-design-keywords"
                title="Design style keywords"
              >
                <Paintbrush className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={openFilePicker}
                disabled={disabled}
                data-testid="button-attach-file"
              >
                <Paperclip className="h-4 w-4" />
              </Button>
              {isSupported && (
                <Button
                  type="button"
                  size="icon"
                  variant={isListening ? "default" : "ghost"}
                  onClick={toggleListening}
                  disabled={disabled}
                  className={isListening ? "bg-red-500 hover:bg-red-600 animate-pulse" : ""}
                  data-testid="button-voice-input"
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </Button>
              )}
              {showQueueOption && onQueueTask && input.trim() && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    onQueueTask(input.trim());
                    setInput("");
                  }}
                  disabled={!input.trim()}
                  data-testid="button-queue-task"
                  title="Queue as task for later"
                  className="text-purple-400 hover:text-purple-300"
                >
                  <ClipboardList className="h-4 w-4" />
                </Button>
              )}
              <Button
                type="submit"
                size="icon"
                disabled={(!input.trim() && !hasAttachments) || disabled || queueStatus?.isFull}
                data-testid="button-send"
                title={isLoading && input.trim() ? "Add to queue" : "Send message"}
              >
                {isLoading && input.trim() ? (
                  <ListPlus className="h-4 w-4" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
          {promptQueue && promptQueue.items.length > 0 && (
            <PromptQueuePanel
              queue={promptQueue}
              expanded={queueExpanded}
              onToggleExpanded={() => setQueueExpanded(!queueExpanded)}
            />
          )}
          <div className="flex items-center justify-between mt-2.5">
            <div className="flex items-center gap-2">
              <p className="text-sm text-muted-foreground">
                {isListening ? (
                  <span className="text-red-500">Listening... Click mic to stop</span>
                ) : isLoading && promptQueue ? (
                  "Enter to queue next prompt"
                ) : (
                  "Enter to send \u00B7 Shift+Enter for new line"
                )}
              </p>
              {promptQueue && promptQueue.pendingCount > 0 && (
                <Badge variant="secondary" className="text-xs px-1.5 py-0" data-testid="badge-queue-count">
                  {promptQueue.pendingCount} queued
                </Badge>
              )}
            </div>
            {onAgentModeChange && (
              <PlanBuildModeToggle
                mode={agentMode}
                onModeChange={onAgentModeChange}
                disabled={isModeDisabled}
              />
            )}
          </div>
          {speechError && (
            <p className="text-sm text-destructive mt-1.5 text-center">{speechError}</p>
          )}
          {attachmentError && (
            <p className="text-sm text-destructive mt-1.5 text-center">{attachmentError}</p>
          )}
          {queueStatus?.isOverloaded && (
            <p className="text-sm text-amber-600 dark:text-amber-400 mt-1.5 text-center" data-testid="text-queue-warning">
              {queueStatus.isFull
                ? "Request queue is full - please wait before sending more"
                : `Queue ${queueStatus.utilizationPercent}% full (${queueStatus.pending}/${queueStatus.maxQueueSize})`}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function QueueItemStatusIcon({ status }: { status: QueueItem["status"] }) {
  switch (status) {
    case "executing":
      return <Loader2 className="h-3.5 w-3.5 text-primary animate-spin shrink-0" />;
    case "completed":
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />;
    case "failed":
      return <AlertCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />;
    default:
      return <div className="h-3.5 w-3.5 rounded-full border-2 border-muted-foreground/30 shrink-0" />;
  }
}

interface PromptQueuePanelProps {
  queue: NonNullable<ReturnType<typeof usePromptQueueSafe>>;
  expanded: boolean;
  onToggleExpanded: () => void;
}

function PromptQueuePanel({ queue, expanded, onToggleExpanded }: PromptQueuePanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const visibleItems = queue.items.filter(i => i.status !== "completed" || Date.now() - i.createdAt < 60000);
  if (visibleItems.length === 0 && !expanded) return null;

  const handleStartEdit = (item: QueueItem) => {
    setEditingId(item.id);
    setEditText(item.prompt);
  };

  const handleSaveEdit = (id: string) => {
    if (editText.trim()) {
      queue.editPrompt(id, editText.trim());
    }
    setEditingId(null);
    setEditText("");
  };

  const handleDragStart = (index: number) => {
    setDragIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== index) {
      const pendingItems = visibleItems.filter(i => i.status === "pending");
      const fromItem = pendingItems[dragIndex];
      const toItem = pendingItems[index];
      if (fromItem && toItem) {
        const realFrom = queue.items.indexOf(fromItem);
        const realTo = queue.items.indexOf(toItem);
        if (realFrom >= 0 && realTo >= 0) {
          queue.reorder(realFrom, realTo);
          setDragIndex(index);
        }
      }
    }
  };

  const handleDragEnd = () => {
    setDragIndex(null);
  };

  const pendingItems = visibleItems.filter(i => i.status === "pending");
  const executingItem = visibleItems.find(i => i.status === "executing");

  return (
    <div className="mt-2 rounded-xl border border-border/40 bg-muted/20 overflow-hidden" data-testid="panel-prompt-queue">
      <button
        onClick={onToggleExpanded}
        className="flex items-center justify-between w-full px-3 py-2 hover:bg-muted/30 transition-colors duration-200"
        data-testid="button-toggle-queue"
      >
        <div className="flex items-center gap-2">
          {expanded ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" /> : <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
          <span className="text-xs font-medium text-muted-foreground">
            Prompt Queue
          </span>
          {queue.pendingCount > 0 && (
            <Badge variant="secondary" className="text-xs px-1.5 py-0">
              {queue.pendingCount}
            </Badge>
          )}
          {queue.paused && (
            <Badge variant="outline" className="text-xs px-1.5 py-0 text-amber-500 border-amber-500/30">
              Paused
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              queue.paused ? queue.resume() : queue.pause();
            }}
            className="h-6 px-1.5"
            data-testid="button-queue-pause"
          >
            {queue.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          </Button>
          {(visibleItems.some(i => i.status === "completed" || i.status === "failed")) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                queue.clearCompleted();
              }}
              className="h-6 px-1.5 text-xs"
              data-testid="button-queue-clear"
            >
              Clear
            </Button>
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border/30 max-h-[200px] overflow-y-auto">
          {executingItem && (
            <div className="flex items-start gap-2 px-3 py-2 bg-primary/5 border-b border-border/20" data-testid={`queue-item-${executingItem.id}`}>
              <QueueItemStatusIcon status="executing" />
              <p className="text-xs text-foreground flex-1 line-clamp-2">{executingItem.prompt}</p>
            </div>
          )}

          <AnimatePresence initial={false}>
          {pendingItems.map((item, index) => (
            <motion.div
              key={item.id}
              layout
              variants={listItem}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={springs.gentle}
              draggable
              onDragStart={() => handleDragStart(index)}
              onDragOver={(e) => handleDragOver(e, index)}
              onDragEnd={handleDragEnd}
              className="flex items-start gap-2 px-3 py-2 border-b border-border/20 last:border-b-0 hover:bg-muted/30 transition-colors duration-200 group"
              data-testid={`queue-item-${item.id}`}
            >
              <GripVertical className="h-3.5 w-3.5 text-muted-foreground/40 mt-0.5 cursor-grab shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
              <QueueItemStatusIcon status={item.status} />
              {editingId === item.id ? (
                <div className="flex-1 flex items-center gap-1">
                  <input
                    type="text"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveEdit(item.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="flex-1 text-xs bg-background border rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-primary/50"
                    autoFocus
                    data-testid={`input-edit-queue-${item.id}`}
                  />
                  <Button variant="ghost" size="sm" className="h-5 w-5 p-0" onClick={() => handleSaveEdit(item.id)}>
                    <Check className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-muted-foreground line-clamp-2">{item.prompt}</p>
                  {item.buildMode && (
                    <BuildModeBadge
                      mode={item.buildMode}
                      editable={item.status === "pending"}
                      onChangeMode={(mode) => queue.editBuildMode(item.id, mode)}
                    />
                  )}
                  {!item.buildMode && item.status === "pending" && (
                    <BuildModeBadge
                      mode={null}
                      editable
                      onChangeMode={(mode) => queue.editBuildMode(item.id, mode)}
                    />
                  )}
                </div>
              )}
              {item.status === "pending" && editingId !== item.id && (
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 w-5 p-0"
                    onClick={() => handleStartEdit(item)}
                    data-testid={`button-edit-queue-${item.id}`}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 w-5 p-0 text-destructive"
                    onClick={() => queue.remove(item.id)}
                    data-testid={`button-remove-queue-${item.id}`}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </motion.div>
          ))}
          </AnimatePresence>

          {visibleItems.filter(i => i.status === "completed").map((item) => (
            <div key={item.id} className="flex items-start gap-2 px-3 py-2 border-b border-border/20 last:border-b-0 opacity-60" data-testid={`queue-item-${item.id}`}>
              <QueueItemStatusIcon status="completed" />
              <p className="text-xs text-muted-foreground flex-1 line-clamp-1 line-through">{item.prompt}</p>
            </div>
          ))}

          {visibleItems.filter(i => i.status === "failed").map((item) => (
            <div key={item.id} className="flex items-start gap-2 px-3 py-2 border-b border-border/20 last:border-b-0 bg-red-500/5" data-testid={`queue-item-${item.id}`}>
              <QueueItemStatusIcon status="failed" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground line-clamp-1">{item.prompt}</p>
                {item.error && <p className="text-xs text-red-500 mt-0.5 line-clamp-1">{item.error}</p>}
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 w-5 p-0 text-destructive shrink-0"
                onClick={() => queue.remove(item.id)}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}

          {visibleItems.length === 0 && (
            <EmptyState
              icon={ListPlus}
              title="Nothing queued"
              description="Type a follow-up while a build runs and it'll line up here."
              size="sm"
              testId="empty-prompt-queue"
            />
          )}
        </div>
      )}
    </div>
  );
}

const BUILD_MODE_CYCLE: (BuildModeOverride)[] = [null, "quick-fix", "build", "deep-build"];
const BUILD_MODE_LABELS: Record<string, string> = {
  "quick-fix": "Quick Fix",
  "build": "Build",
  "deep-build": "Deep Build",
};

function BuildModeBadge({
  mode,
  editable,
  onChangeMode,
}: {
  mode: BuildModeOverride;
  editable: boolean;
  onChangeMode: (mode: BuildModeOverride) => void;
}) {
  const handleClick = () => {
    if (!editable) return;
    const currentIndex = BUILD_MODE_CYCLE.indexOf(mode);
    const nextIndex = (currentIndex + 1) % BUILD_MODE_CYCLE.length;
    onChangeMode(BUILD_MODE_CYCLE[nextIndex]);
  };

  const label = mode ? BUILD_MODE_LABELS[mode] : "Default";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={!editable}
      className="mt-0.5 inline-flex items-center text-xs px-1.5 py-0 rounded border border-border/40 text-muted-foreground hover:bg-muted/30 transition-colors duration-200 disabled:opacity-50 disabled:cursor-default"
      data-testid="button-queue-build-mode"
    >
      {label}
    </button>
  );
}
