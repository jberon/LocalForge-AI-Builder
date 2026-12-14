import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { usePublicDemo } from "@/hooks/use-public-demo";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ArrowLeft,
  Send,
  Shield,
  Check,
  X,
  RotateCcw,
  Loader2,
  FileCode,
  Plus,
  Minus,
  AlertTriangle,
  History,
  ShieldCheck,
  Wrench,
  FolderOpen,
  File,
  ChevronDown,
  ChevronRight,
  Copy,
  Search,
  Trash2,
  Clock,
} from "lucide-react";
import Editor from "@monaco-editor/react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { LLMSettings } from "@shared/schema";

interface DiffChange {
  filePath: string;
  diff: string;
  linesAdded: number;
  linesRemoved: number;
}

interface Proposal {
  id: string;
  explanation: string;
  timestamp: number;
  changes: DiffChange[];
}

interface SnapshotInfo {
  id: string;
  timestamp: number;
  description: string;
}

type MessageRole = "user" | "assistant" | "system";

interface Message {
  id: string;
  role: MessageRole;
  content: string;
  proposal?: Proposal;
  timestamp: number;
}

interface FileTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children: FileTreeNode[];
}

interface ChangeHistoryEntry {
  id: string;
  timestamp: number;
  description: string;
  filesChanged: string[];
  linesAdded: number;
  linesRemoved: number;
  snapshotId: string;
  proposal?: Proposal;
}

const SETTINGS_KEY = "localforge-llm-settings";
const CHAT_HISTORY_KEY = "localforge-platform-editor-chat";
const CHANGE_HISTORY_KEY = "localforge-platform-editor-history";

function loadChangeHistory(): ChangeHistoryEntry[] {
  try {
    const stored = localStorage.getItem(CHANGE_HISTORY_KEY);
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return [];
}

function getFileLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts': case 'tsx': return 'typescript';
    case 'js': case 'jsx': return 'javascript';
    case 'json': return 'json';
    case 'md': return 'markdown';
    case 'css': return 'css';
    case 'html': return 'html';
    case 'sql': return 'sql';
    case 'sh': return 'shell';
    case 'yml': case 'yaml': return 'yaml';
    default: return 'plaintext';
  }
}

function loadSavedMessages(): Message[] {
  try {
    const stored = localStorage.getItem(CHAT_HISTORY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch { /* ignore */ }
  return [{
    id: "welcome",
    role: "system" as MessageRole,
    content: "Welcome to the Platform Editor. Describe what you want to change about LocalForge, and I'll propose the code modifications. You'll review a diff before anything is applied, and a snapshot is saved automatically so you can always roll back.",
    timestamp: Date.now(),
  }];
}

function getStoredSettings(): LLMSettings {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return {
    endpoint: "http://localhost:1234/v1",
    model: "",
    temperature: 0.3,
    useDualModels: false,
    plannerModel: "",
    plannerTemperature: 0.3,
    builderModel: "",
    builderTemperature: 0.7,
    webSearchEnabled: false,
    serperApiKey: "",
    productionMode: true,
    performanceProfile: "balanced",
  };
}

function buildFileTree(files: string[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];
  const dirMap = new Map<string, FileTreeNode>();

  for (const filePath of files.sort()) {
    const parts = filePath.split("/");
    let currentChildren = root;
    let currentPath = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      if (isLast) {
        currentChildren.push({
          name: part,
          path: filePath,
          isDir: false,
          children: [],
        });
      } else {
        let dirNode = dirMap.get(currentPath);
        if (!dirNode) {
          dirNode = {
            name: part,
            path: currentPath,
            isDir: true,
            children: [],
          };
          dirMap.set(currentPath, dirNode);
          currentChildren.push(dirNode);
        }
        currentChildren = dirNode.children;
      }
    }
  }

  return root;
}

function filterFiles(files: string[], query: string): string[] {
  if (!query.trim()) return files;
  const lower = query.toLowerCase();
  return files.filter(f => f.toLowerCase().includes(lower));
}

function collectAllFiles(node: FileTreeNode): string[] {
  if (!node.isDir) return [node.path];
  return node.children.flatMap(collectAllFiles);
}

function FileTreeItem({
  node,
  depth,
  index,
  selectedFiles,
  onFileToggle,
  onFilePreview,
}: {
  node: FileTreeNode;
  depth: number;
  index: number;
  selectedFiles: Set<string>;
  onFileToggle: (path: string) => void;
  onFilePreview: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 1);

  if (node.isDir) {
    const allFilesInFolder = collectAllFiles(node);
    const allSelected = allFilesInFolder.length > 0 && allFilesInFolder.every(f => selectedFiles.has(f));
    const someSelected = allFilesInFolder.some(f => selectedFiles.has(f));

    return (
      <div>
        <div
          className="w-full flex items-center gap-1.5 px-2 py-1 text-left text-sm hover-elevate rounded-md"
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
        >
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            onCheckedChange={() => {
              for (const f of allFilesInFolder) {
                if (allSelected) {
                  onFileToggle(f);
                } else if (!selectedFiles.has(f)) {
                  onFileToggle(f);
                }
              }
            }}
            className="w-3.5 h-3.5 shrink-0"
            data-testid={`checkbox-file-${node.path.replace(/[\/\.]/g, "-")}`}
          />
          <button
            className="flex items-center gap-1.5 flex-1 min-w-0"
            onClick={() => setExpanded(!expanded)}
            data-testid={`folder-toggle-${node.path.replace(/[\/\.]/g, "-")}`}
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            )}
            <FolderOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate text-muted-foreground font-medium">{node.name}</span>
          </button>
        </div>
        {expanded && node.children.map((child, i) => (
          <FileTreeItem
            key={child.path}
            node={child}
            depth={depth + 1}
            index={index + i}
            selectedFiles={selectedFiles}
            onFileToggle={onFileToggle}
            onFilePreview={onFilePreview}
          />
        ))}
      </div>
    );
  }

  const isSelected = selectedFiles.has(node.path);

  return (
    <div
      className={`w-full flex items-center gap-1.5 px-2 py-1 text-left text-sm rounded-md ${
        isSelected ? "bg-primary/10 text-primary" : "hover-elevate"
      }`}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
      data-testid={`file-item-${node.path.replace(/[\/\.]/g, "-")}`}
    >
      <Checkbox
        checked={isSelected}
        onCheckedChange={() => onFileToggle(node.path)}
        className="w-3.5 h-3.5 shrink-0"
        data-testid={`checkbox-file-${node.path.replace(/[\/\.]/g, "-")}`}
      />
      <button
        className="flex items-center gap-1.5 flex-1 min-w-0"
        onClick={() => onFilePreview(node.path)}
      >
        <File className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{node.name}</span>
      </button>
    </div>
  );
}

function DiffViewer({ diff, filePath, linesAdded, linesRemoved, defaultExpanded = true }: { diff: string; filePath: string; linesAdded?: number; linesRemoved?: number; defaultExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);
  const lines = diff.split("\n");

  const parsedLines = useMemo(() => {
    let oldLine = 1;
    let newLine = 1;
    return lines.map((line) => {
      if (line.startsWith("+ ")) {
        const result = { type: "add" as const, oldNum: null as number | null, newNum: newLine, content: line.slice(2) };
        newLine++;
        return result;
      } else if (line.startsWith("- ")) {
        const result = { type: "remove" as const, oldNum: oldLine, newNum: null as number | null, content: line.slice(2) };
        oldLine++;
        return result;
      } else {
        const result = { type: "context" as const, oldNum: oldLine, newNum: newLine, content: line };
        oldLine++;
        newLine++;
        return result;
      }
    });
  }, [lines]);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(diff).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [diff]);

  return (
    <div className="rounded-md border overflow-hidden" data-testid={`diff-viewer-${filePath}`}>
      <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b">
        <button
          className="flex items-center gap-2 flex-1 min-w-0 text-left"
          onClick={() => setExpanded(!expanded)}
          data-testid={`button-toggle-diff-${filePath}`}
        >
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )}
          <FileCode className="w-4 h-4 text-muted-foreground shrink-0" />
          <span className="text-sm font-mono truncate">{filePath}</span>
          {(linesAdded !== undefined || linesRemoved !== undefined) && (
            <span className="flex items-center gap-1.5 ml-auto shrink-0">
              {linesAdded !== undefined && linesAdded > 0 && (
                <span className="text-xs text-green-600 dark:text-green-400 font-mono">+{linesAdded}</span>
              )}
              {linesRemoved !== undefined && linesRemoved > 0 && (
                <span className="text-xs text-red-600 dark:text-red-400 font-mono">-{linesRemoved}</span>
              )}
            </span>
          )}
        </button>
        <Button
          size="icon"
          variant="ghost"
          onClick={handleCopy}
          data-testid={`button-copy-diff-${filePath}`}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-green-600 dark:text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
        </Button>
      </div>
      {expanded && (
        <ScrollArea className="max-h-80">
          <div className="text-xs font-mono leading-5">
            {parsedLines.map((parsed, i) => {
              let rowBg = "";
              let textClass = "text-muted-foreground";
              let indicator = " ";
              if (parsed.type === "add") {
                rowBg = "bg-green-500/10";
                textClass = "text-green-600 dark:text-green-400";
                indicator = "+";
              } else if (parsed.type === "remove") {
                rowBg = "bg-red-500/10";
                textClass = "text-red-600 dark:text-red-400";
                indicator = "-";
              }
              return (
                <div key={i} className={`flex ${rowBg}`} data-testid={`diff-line-${i}`}>
                  <span className="w-10 shrink-0 text-right pr-1 text-muted-foreground/60 select-none">
                    {parsed.oldNum ?? ""}
                  </span>
                  <span className="w-10 shrink-0 text-right pr-1 text-muted-foreground/60 select-none">
                    {parsed.newNum ?? ""}
                  </span>
                  <span className={`w-5 shrink-0 text-center select-none ${textClass}`}>
                    {indicator}
                  </span>
                  <span className={`flex-1 pr-3 whitespace-pre ${textClass}`}>
                    {parsed.content || "\u00A0"}
                  </span>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function ProposalCard({
  proposal,
  onApprove,
  onReject,
  isApplying,
}: {
  proposal: Proposal;
  onApprove: () => void;
  onReject: () => void;
  isApplying: boolean;
}) {
  const totalAdded = proposal.changes.reduce((s, c) => s + c.linesAdded, 0);
  const totalRemoved = proposal.changes.reduce((s, c) => s + c.linesRemoved, 0);

  return (
    <div className="space-y-3" data-testid="proposal-card">
      <div className="flex items-center gap-2 flex-wrap">
        <Badge variant="secondary">
          {proposal.changes.length} {proposal.changes.length === 1 ? "file" : "files"}
        </Badge>
        <Badge variant="secondary" className="text-green-600 dark:text-green-400">
          <Plus className="w-3 h-3 mr-1" />
          {totalAdded}
        </Badge>
        <Badge variant="secondary" className="text-red-600 dark:text-red-400">
          <Minus className="w-3 h-3 mr-1" />
          {totalRemoved}
        </Badge>
      </div>

      <p className="text-sm">{proposal.explanation}</p>

      <div className="space-y-2">
        {proposal.changes.map((change) => (
          <DiffViewer key={change.filePath} diff={change.diff} filePath={change.filePath} linesAdded={change.linesAdded} linesRemoved={change.linesRemoved} />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Button onClick={onApprove} disabled={isApplying} data-testid="button-approve-changes">
          {isApplying ? (
            <Loader2 className="w-4 h-4 animate-spin mr-2" />
          ) : (
            <Check className="w-4 h-4 mr-2" />
          )}
          Apply Changes
        </Button>
        <Button variant="outline" onClick={onReject} disabled={isApplying} data-testid="button-reject-changes">
          <X className="w-4 h-4 mr-2" />
          Reject
        </Button>
      </div>
    </div>
  );
}

function SnapshotList({
  snapshots,
  onRestore,
  isRestoring,
}: {
  snapshots: SnapshotInfo[];
  onRestore: (id: string) => void;
  isRestoring: boolean;
}) {
  if (snapshots.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-4 text-center" data-testid="text-no-snapshots">
        No snapshots yet. Snapshots are created automatically before every change.
      </p>
    );
  }

  return (
    <div className="space-y-2" data-testid="snapshot-list">
      {snapshots.map((snap) => (
        <Card key={snap.id} className="p-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{snap.description}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(snap.timestamp).toLocaleString()}
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onRestore(snap.id)}
              disabled={isRestoring}
              data-testid={`button-restore-${snap.id}`}
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              Restore
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}

function ChangeHistoryPanel({
  entries,
  onUndo,
  onClear,
  isRestoring,
}: {
  entries: ChangeHistoryEntry[];
  onUndo: (snapshotId: string) => void;
  onClear: () => void;
  isRestoring: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const reversed = entries.slice().reverse();

  return (
    <div data-testid="panel-change-history" className="flex flex-col h-full">
      <div className="px-4 py-3 border-b flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Change History</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Track and undo changes</p>
        </div>
        {entries.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onClear}
            data-testid="button-clear-history"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>
      <ScrollArea className="flex-1 p-3">
        {reversed.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            No changes recorded yet. Changes are tracked when proposals are applied.
          </p>
        ) : (
          <div className="space-y-2">
            {reversed.map((entry) => {
              const isExpanded = expandedId === entry.id;
              return (
                <Card
                  key={entry.id}
                  className="p-3"
                  data-testid={`history-entry-${entry.id}`}
                >
                  <button
                    className="w-full text-left"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  >
                    <p className="text-sm line-clamp-2">{entry.description}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(entry.timestamp).toLocaleString()}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <Badge variant="secondary">
                        {entry.filesChanged.length} {entry.filesChanged.length === 1 ? "file" : "files"}
                      </Badge>
                      {entry.linesAdded > 0 && (
                        <Badge variant="secondary" className="text-green-600 dark:text-green-400">
                          <Plus className="w-3 h-3 mr-0.5" />
                          {entry.linesAdded}
                        </Badge>
                      )}
                      {entry.linesRemoved > 0 && (
                        <Badge variant="secondary" className="text-red-600 dark:text-red-400">
                          <Minus className="w-3 h-3 mr-0.5" />
                          {entry.linesRemoved}
                        </Badge>
                      )}
                    </div>
                  </button>
                  {isExpanded && (
                    <div className="mt-2 pt-2 border-t space-y-1">
                      {entry.filesChanged.map((f) => (
                        <div key={f} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <File className="w-3 h-3 shrink-0" />
                          <span className="truncate font-mono">{f}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onUndo(entry.snapshotId)}
                      disabled={isRestoring}
                      data-testid={`button-undo-${entry.id}`}
                    >
                      <RotateCcw className="w-3 h-3 mr-1" />
                      Undo to here
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

function PlatformEditorContent() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>(loadSavedMessages);
  const [input, setInput] = useState("");
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [changeHistory, setChangeHistory] = useState<ChangeHistoryEntry[]>(loadChangeHistory);
  const [showFileBrowser, setShowFileBrowser] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [previewFile, setPreviewFile] = useState<string | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [filePreviewError, setFilePreviewError] = useState<string | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [expandPreview, setExpandPreview] = useState(false);
  const [fileSearchQuery, setFileSearchQuery] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages));
    } catch { /* ignore full storage */ }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(CHANGE_HISTORY_KEY, JSON.stringify(changeHistory));
    } catch { /* ignore */ }
  }, [changeHistory]);

  const { data: protectedData } = useQuery<{ protected: string[] }>({
    queryKey: ["/api/self-edit/protected"],
  });

  const { data: snapshotsData, refetch: refetchSnapshots } = useQuery<{ snapshots: SnapshotInfo[] }>({
    queryKey: ["/api/self-edit/snapshots"],
  });

  const { data: filesData, isLoading: isLoadingFiles } = useQuery<{ files: string[] }>({
    queryKey: ["/api/self-edit/files"],
    enabled: showFileBrowser,
  });

  const filteredFiles = useMemo(() => {
    if (!filesData?.files) return [];
    return filterFiles(filesData.files, fileSearchQuery);
  }, [filesData?.files, fileSearchQuery]);

  const fileTree = useMemo(() => {
    return buildFileTree(filteredFiles);
  }, [filteredFiles]);

  const fileCount = filesData?.files?.length || 0;

  const handleFileToggle = useCallback((filePath: string) => {
    setSelectedFiles(prev => {
      const next = new Set(prev);
      if (next.has(filePath)) {
        next.delete(filePath);
      } else {
        next.add(filePath);
      }
      return next;
    });
  }, []);

  const handleFilePreview = useCallback(async (filePath: string) => {
    setPreviewFile(filePath);
    setFilePreview(null);
    setFilePreviewError(null);
    setIsLoadingFile(true);
    setExpandPreview(false);

    try {
      const res = await apiRequest("POST", "/api/self-edit/read-file", { filePath });
      const data = await res.json() as { filePath: string; content: string };
      setFilePreview(data.content);
    } catch (err) {
      setFilePreviewError(err instanceof Error ? err.message : "Failed to load file");
    } finally {
      setIsLoadingFile(false);
    }
  }, []);

  const handleClearFiles = useCallback(() => {
    setSelectedFiles(new Set());
  }, []);

  const handleClearPreview = useCallback(() => {
    setPreviewFile(null);
    setFilePreview(null);
    setFilePreviewError(null);
    setExpandPreview(false);
  }, []);

  const handleClearChat = useCallback(() => {
    const welcomeMsg: Message = {
      id: "welcome",
      role: "system",
      content: "Welcome to the Platform Editor. Describe what you want to change about LocalForge, and I'll propose the code modifications. You'll review a diff before anything is applied, and a snapshot is saved automatically so you can always roll back.",
      timestamp: Date.now(),
    };
    setMessages([welcomeMsg]);
    localStorage.removeItem(CHAT_HISTORY_KEY);
  }, []);

  const proposeMutation = useMutation({
    mutationFn: async ({ prompt, targetFiles }: { prompt: string; targetFiles?: string[] }) => {
      const settings = getStoredSettings();
      const res = await apiRequest("POST", "/api/self-edit/propose", { prompt, settings, targetFiles });
      return res.json() as Promise<Proposal>;
    },
    onSuccess: (proposal) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: "Here are the proposed changes:",
          proposal,
          timestamp: Date.now(),
        },
      ]);
    },
    onError: (error) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: `I couldn't generate changes: ${error.message}`,
          timestamp: Date.now(),
        },
      ]);
    },
  });

  const appliedProposalRef = useRef<Proposal | null>(null);

  const applyMutation = useMutation({
    mutationFn: async (proposalId: string) => {
      const res = await apiRequest("POST", "/api/self-edit/apply", { proposalId });
      return res.json() as Promise<{
        applied: number;
        errors: string[];
        snapshotId: string;
        bootTestPassed: boolean;
        rolledBack: boolean;
        bootError?: string;
      }>;
    },
    onSuccess: (result) => {
      refetchSnapshots();

      if (result.rolledBack) {
        setMessages((prev) => [
          ...prev,
          {
            id: `result-${Date.now()}`,
            role: "system",
            content: `Applied ${result.applied} file(s), but the boot test failed: ${result.bootError || "unknown error"}. Changes were automatically rolled back to keep the app running.`,
            timestamp: Date.now(),
          },
        ]);
        toast({ title: "Auto-rolled back", description: "Boot test failed. Changes were reverted.", variant: "destructive" });
      } else if (result.bootTestPassed) {
        setMessages((prev) => [
          ...prev,
          {
            id: `result-${Date.now()}`,
            role: "system",
            content: `Successfully applied ${result.applied} file(s) and the boot test passed. A snapshot was saved (${result.snapshotId}) so you can roll back if needed.${result.errors.length ? ` Warnings: ${result.errors.join(", ")}` : ""}`,
            timestamp: Date.now(),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `result-${Date.now()}`,
            role: "system",
            content: `Applied ${result.applied} file(s).${result.errors.length ? ` Errors: ${result.errors.join(", ")}` : ""} Snapshot: ${result.snapshotId}`,
            timestamp: Date.now(),
          },
        ]);
      }

      const appliedProposal = appliedProposalRef.current;
      if (appliedProposal) {
        const entry: ChangeHistoryEntry = {
          id: `change-${Date.now()}`,
          timestamp: Date.now(),
          description: appliedProposal.explanation,
          filesChanged: appliedProposal.changes.map(c => c.filePath),
          linesAdded: appliedProposal.changes.reduce((s, c) => s + c.linesAdded, 0),
          linesRemoved: appliedProposal.changes.reduce((s, c) => s + c.linesRemoved, 0),
          snapshotId: result.snapshotId,
          proposal: appliedProposal,
        };
        setChangeHistory(prev => [...prev, entry]);
        appliedProposalRef.current = null;
      }
    },
    onError: (error) => {
      toast({ title: "Failed to apply", description: error.message, variant: "destructive" });
      appliedProposalRef.current = null;
    },
  });

  const discardMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/self-edit/discard", {});
    },
    onSuccess: () => {
      setMessages((prev) => [
        ...prev,
        {
          id: `discard-${Date.now()}`,
          role: "system",
          content: "Changes rejected. No files were modified.",
          timestamp: Date.now(),
        },
      ]);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (snapshotId: string) => {
      const res = await apiRequest("POST", "/api/self-edit/restore", { snapshotId });
      return res.json() as Promise<{ restored: number; errors: string[] }>;
    },
    onSuccess: (result) => {
      refetchSnapshots();
      setMessages((prev) => [
        ...prev,
        {
          id: `restore-${Date.now()}`,
          role: "system",
          content: `Restored ${result.restored} file(s).${result.errors.length ? ` Errors: ${result.errors.join(", ")}` : ""}`,
          timestamp: Date.now(),
        },
      ]);
      toast({ title: "Snapshot restored", description: `${result.restored} file(s) restored` });
    },
    onError: (error) => {
      toast({ title: "Restore failed", description: error.message, variant: "destructive" });
    },
  });


  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || proposeMutation.isPending) return;

    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", content: trimmed, timestamp: Date.now() },
    ]);
    setInput("");

    const previousContext = messages
      .filter(m => m.role === "user" || (m.role === "assistant" && m.proposal))
      .slice(-3)
      .map(m => m.role === "user" ? `User: ${m.content}` : `Assistant: proposed changes to ${m.proposal?.changes.map(c => c.filePath).join(", ")}`)
      .join("\n");

    const contextualPrompt = previousContext
      ? `Previous context:\n${previousContext}\n\nCurrent request: ${trimmed}`
      : trimmed;

    const targetFiles = selectedFiles.size > 0 ? Array.from(selectedFiles) : undefined;
    proposeMutation.mutate({ prompt: contextualPrompt, targetFiles });
  }, [input, proposeMutation, selectedFiles, messages]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className="flex flex-col h-screen bg-background" data-testid="page-platform-editor">
      <header className="flex flex-wrap items-center gap-2 px-4 py-3 border-b shrink-0">
        <Button
          size="icon"
          variant="ghost"
          onClick={() => navigate("/")}
          data-testid="button-back"
        >
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <Wrench className="w-5 h-5 text-muted-foreground shrink-0" />
          <h1 className="text-lg font-semibold truncate">Platform Editor</h1>
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-2 overflow-x-auto pb-1">
          <Button
            size="sm"
            className="shrink-0"
            variant={showFileBrowser ? "default" : "outline"}
            onClick={() => setShowFileBrowser(!showFileBrowser)}
            data-testid="button-toggle-files"
          >
            <FolderOpen className="w-4 h-4 mr-1" />
            Browse Files
            {fileCount > 0 && (
              <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 no-default-hover-elevate no-default-active-elevate">
                {fileCount}
              </Badge>
            )}
          </Button>
          <Button
            size="sm"
            className="shrink-0"
            variant={showHistory ? "default" : "outline"}
            onClick={() => { setShowHistory(!showHistory); if (!showHistory) setShowSnapshots(false); }}
            data-testid="button-toggle-history"
          >
            <Clock className="w-4 h-4 mr-1" />
            Changes
            {changeHistory.length > 0 && (
              <Badge variant="secondary" className="ml-1.5 text-xs px-1.5 py-0 no-default-hover-elevate no-default-active-elevate">
                {changeHistory.length}
              </Badge>
            )}
          </Button>
          <Button
            size="sm"
            className="shrink-0"
            variant={showSnapshots ? "default" : "outline"}
            onClick={() => { setShowSnapshots(!showSnapshots); if (!showSnapshots) setShowHistory(false); }}
            data-testid="button-toggle-snapshots"
          >
            <History className="w-4 h-4 mr-1" />
            Snapshots
          </Button>
          <Button
            size="sm"
            className="shrink-0"
            variant="ghost"
            onClick={handleClearChat}
            data-testid="button-clear-chat"
            title="Clear conversation"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
          <Button
            size="sm"
            className="shrink-0"
            variant="outline"
            onClick={() => navigate("/settings")}
            data-testid="button-settings"
          >
            Settings
          </Button>
        </div>
      </header>

       <div className="flex flex-1 min-h-0 flex-col overflow-y-auto sm:flex-row sm:overflow-hidden">
        {showFileBrowser && (
           <div className="w-full h-[min(40dvh,20rem)] sm:w-72 sm:h-auto border-b sm:border-b-0 sm:border-r shrink-0 flex flex-col bg-muted/20" data-testid="panel-file-browser">
            <div className="px-4 py-3 border-b">
              <h2 className="text-sm font-semibold">File Browser</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Select files for editing, click name to preview</p>
            </div>
            <div className="px-3 py-2 border-b">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  value={fileSearchQuery}
                  onChange={(e) => setFileSearchQuery(e.target.value)}
                  placeholder="Search files..."
                  className="pl-8 pr-8"
                  data-testid="input-file-search"
                />
                {fileSearchQuery && (
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover-elevate rounded-full p-0.5"
                    onClick={() => setFileSearchQuery("")}
                    data-testid="button-clear-search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <ScrollArea className="flex-1">
              <div className="p-2">
                {isLoadingFiles ? (
                  <div className="flex items-center justify-center py-4 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Loading files...</span>
                  </div>
                ) : fileTree.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    {fileSearchQuery ? "No files match your search." : "No editable files found."}
                  </p>
                ) : (
                  fileTree.map((node, i) => (
                    <FileTreeItem
                      key={node.path}
                      node={node}
                      depth={0}
                      index={i}
                      selectedFiles={selectedFiles}
                      onFileToggle={handleFileToggle}
                      onFilePreview={handleFilePreview}
                    />
                  ))
                )}
              </div>
            </ScrollArea>

            {(isLoadingFile || filePreview !== null || filePreviewError) && (
              <div className="border-t">
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground truncate">
                    {previewFile?.split("/").pop() || "Preview"}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleClearPreview}
                    className="h-6 px-2 text-xs"
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
                {isLoadingFile && (
                  <div className="px-3 pb-3 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">Loading...</span>
                  </div>
                )}
                {filePreviewError && (
                  <div className="px-3 pb-3">
                    <p className="text-xs text-red-600 dark:text-red-400">{filePreviewError}</p>
                  </div>
                )}
                {filePreview !== null && !isLoadingFile && (
                  <div>
                    <div data-testid="text-file-preview" style={{ height: expandPreview ? 400 : 200 }}>
                      <Editor
                        height="100%"
                        language={getFileLanguage(previewFile || "")}
                        value={filePreview}
                        theme="vs-dark"
                        options={{
                          readOnly: true,
                          minimap: { enabled: false },
                          scrollBeyondLastLine: false,
                          fontSize: 12,
                          lineNumbers: "on",
                          wordWrap: "on",
                          folding: false,
                          renderLineHighlight: "none",
                          overviewRulerLanes: 0,
                          hideCursorInOverviewRuler: true,
                          scrollbar: { vertical: "auto", horizontal: "auto" },
                        }}
                      />
                    </div>
                    <div className="px-3 pb-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandPreview(!expandPreview)}
                        className="h-6 px-2 text-xs w-full"
                      >
                        {expandPreview ? "Show less" : "Show more"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

         <div className="flex flex-col flex-1 min-w-0 min-h-[16rem] sm:min-h-0">
          <ScrollArea className="flex-1 p-4">
            <div className="max-w-3xl mx-auto space-y-4 pb-4">
              {messages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground rounded-2xl rounded-br-sm px-4 py-2"
                        : msg.role === "system"
                          ? "bg-muted/50 rounded-lg px-4 py-2 border"
                          : "bg-card rounded-2xl rounded-bl-sm px-4 py-3 border"
                    }`}
                    data-testid={`message-${msg.role}-${msg.id}`}
                  >
                    {msg.role === "system" && (
                      <div className="flex items-center gap-1.5 mb-1">
                        {msg.content.includes("Boot test passed") ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                        ) : msg.content.includes("warning") || msg.content.includes("error") ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-yellow-600 dark:text-yellow-400" />
                        ) : (
                          <Shield className="w-3.5 h-3.5 text-muted-foreground" />
                        )}
                        <span className="text-xs font-medium text-muted-foreground">System</span>
                      </div>
                    )}
                    <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                    {msg.proposal && (
                      <div className="mt-3">
                        <ProposalCard
                          proposal={msg.proposal}
                          onApprove={() => { appliedProposalRef.current = msg.proposal!; applyMutation.mutate(msg.proposal!.id); }}
                          onReject={() => discardMutation.mutate()}
                          isApplying={applyMutation.isPending}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {proposeMutation.isPending && (
                <div className="flex justify-start">
                  <div className="bg-card rounded-2xl rounded-bl-sm px-4 py-3 border">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Analyzing and generating changes...</span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>

          <div className="border-t p-4 shrink-0">
            {selectedFiles.size > 0 && (
              <div className="max-w-3xl mx-auto mb-2 flex items-center gap-1.5 flex-wrap">
                {Array.from(selectedFiles).slice(0, 3).map((f) => (
                  <Badge key={f} variant="secondary" className="gap-1" data-testid={`text-selected-file-${f.replace(/[\/\.]/g, "-")}`}>
                    <File className="w-3 h-3" />
                    {f.split("/").pop()}
                    <button
                      onClick={() => handleFileToggle(f)}
                      className="ml-1 rounded-full hover-elevate"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
                {selectedFiles.size > 3 && (
                  <Badge variant="secondary">+{selectedFiles.size - 3} more</Badge>
                )}
                {selectedFiles.size > 1 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleClearFiles}
                    className="text-xs"
                    data-testid="button-clear-all-files"
                  >
                    Clear all
                  </Button>
                )}
              </div>
            )}
            <div className="max-w-3xl mx-auto flex gap-2">
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  selectedFiles.size === 1
                    ? `Edit ${Array.from(selectedFiles)[0].split("/").pop()}: describe what to change...`
                    : selectedFiles.size > 1
                      ? `Edit ${selectedFiles.size} files: describe what to change...`
                      : "Describe what you want to change..."
                }
                className="min-h-[44px] max-h-32 resize-none flex-1"
                rows={1}
                disabled={proposeMutation.isPending}
                data-testid="input-prompt"
              />
              <Button
                size="icon"
                onClick={handleSend}
                disabled={!input.trim() || proposeMutation.isPending}
                data-testid="button-send"
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
            <div className="max-w-3xl mx-auto mt-2 flex items-center gap-1.5">
              <Shield className="w-3 h-3 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">
                {protectedData?.protected.length || 0} core files protected from modification
              </span>
            </div>
          </div>
        </div>

        {showHistory && (
           <div className="w-full h-[min(40dvh,20rem)] sm:w-80 sm:h-auto border-t sm:border-t-0 sm:border-l shrink-0 flex flex-col bg-muted/20">
            <ChangeHistoryPanel
              entries={changeHistory}
              onUndo={(snapshotId) => restoreMutation.mutate(snapshotId)}
              onClear={() => setChangeHistory([])}
              isRestoring={restoreMutation.isPending}
            />
          </div>
        )}
        {showSnapshots && (
           <div className="w-full h-[min(40dvh,20rem)] sm:w-80 sm:h-auto border-t sm:border-t-0 sm:border-l shrink-0 flex flex-col bg-muted/20">
            <div className="px-4 py-3 border-b">
              <h2 className="text-sm font-semibold">Snapshots</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Roll back to a previous state</p>
            </div>
            <ScrollArea className="flex-1 p-3">
              <SnapshotList
                snapshots={snapshotsData?.snapshots || []}
                onRestore={(id) => restoreMutation.mutate(id)}
                isRestoring={restoreMutation.isPending}
              />
            </ScrollArea>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PlatformEditorPage() {
  const { ready, isBlocked, message } = usePublicDemo();
  if (!ready) return null;
  if (isBlocked("self-edit")) {
    return (
      <div className="flex h-screen items-center justify-center bg-background p-6" data-testid="platform-editor-unavailable">
        <div className="max-w-md space-y-3 rounded-2xl border bg-card p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Platform Editor is not available here</h1>
          <p className="text-sm text-muted-foreground">{message}</p>
          <a href="/" className="inline-block text-sm text-primary underline-offset-4 hover:underline">Back to home</a>
        </div>
      </div>
    );
  }
  return <PlatformEditorContent />;
}
