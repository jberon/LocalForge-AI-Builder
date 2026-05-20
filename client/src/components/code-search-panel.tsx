import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import {
  Search,
  FileCode,
  Regex,
  ChevronDown,
  ChevronRight,
  Replace,
  ReplaceAll,
  X,
  Check,
  CaseSensitive,
  ArrowDownUp,
} from "lucide-react";
import { useWorkspace } from "@/contexts/workspace-context";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { EmptyState } from "@/components/empty-state";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { GeneratedFile } from "@shared/schema";

interface SearchMatch {
  file: string;
  line: number;
  column: number;
  lineContent: string;
  matchText: string;
  contextBefore: string[];
  contextAfter: string[];
}

interface FileGroup {
  file: string;
  matches: SearchMatch[];
  collapsed: boolean;
}

const FILE_TYPE_FILTERS = [
  { label: ".tsx", ext: ".tsx" },
  { label: ".ts", ext: ".ts" },
  { label: ".css", ext: ".css" },
  { label: ".json", ext: ".json" },
  { label: ".html", ext: ".html" },
  { label: ".js", ext: ".js" },
];

function searchFiles(
  files: GeneratedFile[],
  query: string,
  isRegex: boolean,
  caseSensitive: boolean,
  typeFilters: Set<string>
): SearchMatch[] {
  if (!query || query.length < 2) return [];

  const results: SearchMatch[] = [];
  const filteredFiles =
    typeFilters.size > 0
      ? files.filter((f) => {
          const ext = "." + (f.path.split(".").pop() || "");
          return typeFilters.has(ext);
        })
      : files;

  for (const file of filteredFiles) {
    const lines = file.content.split("\n");
    let regex: RegExp;

    try {
      if (isRegex) {
        regex = new RegExp(query, caseSensitive ? "g" : "gi");
      } else {
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        regex = new RegExp(escaped, caseSensitive ? "g" : "gi");
      }
    } catch {
      return results;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match: RegExpExecArray | null;
      regex.lastIndex = 0;

      while ((match = regex.exec(line)) !== null) {
        const contextStart = Math.max(0, i - 2);
        const contextEnd = Math.min(lines.length - 1, i + 2);

        results.push({
          file: file.path,
          line: i + 1,
          column: match.index + 1,
          lineContent: line,
          matchText: match[0],
          contextBefore: lines.slice(contextStart, i),
          contextAfter: lines.slice(i + 1, contextEnd + 1),
        });

        if (!regex.global) break;
        if (match[0].length === 0) {
          regex.lastIndex++;
        }
      }
    }
  }

  return results;
}

function groupByFile(matches: SearchMatch[]): FileGroup[] {
  const groups = new Map<string, SearchMatch[]>();
  for (const m of matches) {
    const existing = groups.get(m.file);
    if (existing) {
      existing.push(m);
    } else {
      groups.set(m.file, [m]);
    }
  }
  return Array.from(groups.entries()).map(([file, matches]) => ({
    file,
    matches,
    collapsed: false,
  }));
}

function HighlightedLine({
  content,
  matchText,
  isRegex,
  caseSensitive,
}: {
  content: string;
  matchText: string;
  isRegex: boolean;
  caseSensitive: boolean;
}) {
  const parts: { text: string; highlight: boolean }[] = [];

  try {
    let regex: RegExp;
    if (isRegex) {
      regex = new RegExp(matchText, caseSensitive ? "g" : "gi");
    } else {
      const escaped = matchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      regex = new RegExp(escaped, caseSensitive ? "g" : "gi");
    }

    let lastIndex = 0;
    let m: RegExpExecArray | null;
    regex.lastIndex = 0;

    while ((m = regex.exec(content)) !== null) {
      if (m.index > lastIndex) {
        parts.push({ text: content.slice(lastIndex, m.index), highlight: false });
      }
      parts.push({ text: m[0], highlight: true });
      lastIndex = m.index + m[0].length;
      if (m[0].length === 0) {
        regex.lastIndex++;
      }
    }

    if (lastIndex < content.length) {
      parts.push({ text: content.slice(lastIndex), highlight: false });
    }
  } catch {
    parts.push({ text: content, highlight: false });
  }

  if (parts.length === 0) {
    parts.push({ text: content, highlight: false });
  }

  return (
    <span className="font-mono text-xs whitespace-pre">
      {parts.map((p, i) =>
        p.highlight ? (
          <span key={i} className="bg-yellow-500/30 text-yellow-200 rounded-sm px-0.5">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </span>
  );
}

interface CodeSearchPanelProps {
  projectId: string;
}

export function CodeSearchPanel({ projectId }: CodeSearchPanelProps) {
  const w = useWorkspace();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [isRegex, setIsRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [typeFilters, setTypeFilters] = useState<Set<string>>(new Set());
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 150);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  const files = (w.activeProject?.generatedFiles as GeneratedFile[]) || [];

  const matches = useMemo(
    () => searchFiles(files, debounced, isRegex, caseSensitive, typeFilters),
    [files, debounced, isRegex, caseSensitive, typeFilters]
  );

  const fileGroups = useMemo(() => groupByFile(matches), [matches]);

  const toggleFileCollapse = useCallback((file: string) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(file)) next.delete(file);
      else next.add(file);
      return next;
    });
  }, []);

  const toggleTypeFilter = useCallback((ext: string) => {
    setTypeFilters((prev) => {
      const next = new Set(prev);
      if (next.has(ext)) next.delete(ext);
      else next.add(ext);
      return next;
    });
  }, []);

  const handleResultClick = useCallback(
    (match: SearchMatch) => {
      const file = files.find((f) => f.path === match.file);
      if (file) {
        w.setSelectedFile(file);
        w.panels.setPanel("showFileExplorer", true);
      }
    },
    [files, w]
  );

  const replaceInFileMutation = useMutation({
    mutationFn: async ({
      filePath,
      content,
    }: {
      filePath: string;
      content: string;
    }) => {
      const res = await apiRequest("PATCH", `/api/projects/${projectId}/files`, {
        path: filePath,
        content,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    },
  });

  const handleReplaceSingle = useCallback(
    (match: SearchMatch) => {
      const file = files.find((f) => f.path === match.file);
      if (!file) return;

      const lines = file.content.split("\n");
      const lineIndex = match.line - 1;
      if (lineIndex < 0 || lineIndex >= lines.length) return;

      try {
        let regex: RegExp;
        if (isRegex) {
          regex = new RegExp(query, caseSensitive ? "" : "i");
        } else {
          const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          regex = new RegExp(escaped, caseSensitive ? "" : "i");
        }
        lines[lineIndex] = lines[lineIndex].replace(regex, replaceText);
      } catch {
        return;
      }

      replaceInFileMutation.mutate({
        filePath: file.path,
        content: lines.join("\n"),
      });
      toast({ title: "Replaced", description: `1 occurrence in ${match.file}` });
    },
    [files, query, replaceText, isRegex, caseSensitive, replaceInFileMutation, toast]
  );

  const handleReplaceAll = useCallback(() => {
    if (!query || matches.length === 0) return;

    const fileChanges = new Map<string, string>();

    for (const file of files) {
      try {
        let regex: RegExp;
        if (isRegex) {
          regex = new RegExp(query, caseSensitive ? "g" : "gi");
        } else {
          const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          regex = new RegExp(escaped, caseSensitive ? "g" : "gi");
        }

        const newContent = file.content.replace(regex, replaceText);
        if (newContent !== file.content) {
          fileChanges.set(file.path, newContent);
        }
      } catch {
        continue;
      }
    }

    let replaced = 0;
    for (const [filePath, content] of fileChanges) {
      replaceInFileMutation.mutate({ filePath, content });
      replaced++;
    }

    if (replaced > 0) {
      toast({
        title: "Replaced all",
        description: `${matches.length} occurrences across ${replaced} files`,
      });
    }
  }, [files, query, replaceText, matches, isRegex, caseSensitive, replaceInFileMutation, toast]);

  const availableExtensions = useMemo(() => {
    const exts = new Set<string>();
    for (const f of files) {
      const ext = "." + (f.path.split(".").pop() || "");
      exts.add(ext);
    }
    return FILE_TYPE_FILTERS.filter((ft) => exts.has(ft.ext));
  }, [files]);

  return (
    <div className="flex flex-col h-full" data-testid="panel-code-search">
      <div className="p-3 space-y-2 border-b border-border/40">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              ref={searchInputRef}
              placeholder="Search in project files..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 pl-8 pr-2 text-sm"
              data-testid="input-code-search-query"
            />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={caseSensitive ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setCaseSensitive(!caseSensitive)}
                className="h-8 w-8 shrink-0"
                data-testid="button-case-sensitive"
              >
                <CaseSensitive className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Match case</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={isRegex ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setIsRegex(!isRegex)}
                className="h-8 w-8 shrink-0"
                data-testid="button-regex-toggle"
              >
                <Regex className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Use regular expression</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={showReplace ? "secondary" : "ghost"}
                size="icon"
                onClick={() => setShowReplace(!showReplace)}
                className="h-8 w-8 shrink-0"
                data-testid="button-toggle-replace"
              >
                <ArrowDownUp className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Toggle replace</TooltipContent>
          </Tooltip>
        </div>

        {showReplace && (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Replace className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="Replace with..."
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                className="h-8 pl-8 pr-2 text-sm"
                data-testid="input-replace-text"
              />
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleReplaceAll}
                  disabled={!query || matches.length === 0 || replaceInFileMutation.isPending}
                  className="h-8 w-8 shrink-0"
                  data-testid="button-replace-all"
                >
                  <ReplaceAll className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Replace all</TooltipContent>
            </Tooltip>
          </div>
        )}

        {availableExtensions.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {availableExtensions.map((ft) => (
              <Badge
                key={ft.ext}
                variant={typeFilters.has(ft.ext) ? "default" : "outline"}
                className="cursor-pointer text-[11px] px-1.5 py-0 h-5 transition-colors duration-200"
                onClick={() => toggleTypeFilter(ft.ext)}
                data-testid={`filter-${ft.ext.replace(".", "")}`}
              >
                {ft.label}
              </Badge>
            ))}
          </div>
        )}

        {debounced.length >= 2 && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground" data-testid="text-match-count">
              {matches.length} {matches.length === 1 ? "result" : "results"} in{" "}
              {fileGroups.length} {fileGroups.length === 1 ? "file" : "files"}
            </span>
            {isRegex && debounced && (
              <span className="text-[10px] text-muted-foreground/60">regex</span>
            )}
          </div>
        )}
      </div>

      <ScrollArea className="flex-1">
        {fileGroups.length > 0 ? (
          <div className="py-1">
            {fileGroups.map((group) => {
              const isCollapsed = collapsedFiles.has(group.file);
              return (
                <div key={group.file} className="border-b border-border/20 last:border-b-0">
                  <button
                    className="flex items-center gap-2 w-full px-3 py-1.5 text-left hover:bg-muted/50 transition-colors duration-200"
                    onClick={() => toggleFileCollapse(group.file)}
                    data-testid={`file-group-${group.file.replace(/[/.]/g, "-")}`}
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <FileCode className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <span className="text-xs font-medium truncate flex-1">{group.file}</span>
                    <Badge variant="secondary" className="text-[10px] px-1 py-0 h-4 shrink-0">
                      {group.matches.length}
                    </Badge>
                  </button>

                  {!isCollapsed && (
                    <div>
                      {group.matches.map((match, idx) => (
                        <div
                          key={`${match.line}-${match.column}-${idx}`}
                          className="group flex items-start gap-2 px-3 py-1 ml-5 hover:bg-muted/30 cursor-pointer transition-colors duration-200"
                          onClick={() => handleResultClick(match)}
                          data-testid={`search-result-${group.file.replace(/[/.]/g, "-")}-${match.line}`}
                        >
                          <span className="text-[10px] text-muted-foreground/60 w-8 text-right shrink-0 pt-0.5 font-mono">
                            {match.line}
                          </span>
                          <div className="flex-1 min-w-0 overflow-hidden">
                            <HighlightedLine
                              content={match.lineContent.trimStart()}
                              matchText={debounced}
                              isRegex={isRegex}
                              caseSensitive={caseSensitive}
                            />
                          </div>
                          {showReplace && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleReplaceSingle(match);
                                  }}
                                  disabled={replaceInFileMutation.isPending}
                                  className="h-5 w-5 opacity-0 group-hover:opacity-100 shrink-0"
                                  data-testid={`button-replace-single-${match.line}`}
                                >
                                  <Check className="h-3 w-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Replace this occurrence</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : debounced.length >= 2 ? (
          <EmptyState
            icon={Search}
            title={`No matches for "${debounced}"`}
            description="Try a different term, or widen your file-type filters."
            action={typeFilters.size > 0 ? {
              label: "Clear file type filters",
              onClick: () => setTypeFilters(new Set()),
              testId: "button-clear-filters",
            } : undefined}
            testId="empty-code-search"
          />
        ) : (
          <div className="flex flex-col items-center justify-center py-12 text-center px-4">
            <Search className="h-8 w-8 text-muted-foreground/40 mb-3" />
            <p className="text-sm text-muted-foreground">
              Enter at least 2 characters to search
            </p>
            <p className="text-xs text-muted-foreground/60 mt-1">
              Toggle regex or case sensitivity for advanced matching
            </p>
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
