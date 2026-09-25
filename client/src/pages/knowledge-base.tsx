import { useState, useEffect, useCallback } from "react";
import { useLLMConnection } from "@/hooks/use-llm-connection";
import { useServiceHealth } from "@/hooks/use-service-health";
import { useParams, useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BookOpen,
  ArrowLeft,
  Search,
  Plus,
  Trash2,
  ExternalLink,
  Loader2,
  Sparkles,
  Globe,
  FileText,
  Tag,
  X,
  Check,
  Zap,
} from "lucide-react";

interface KBResearchEntry {
  id: string;
  knowledgeBaseId: string;
  projectId: string;
  title: string;
  content: string;
  summary: string | null;
  sourceUrl: string | null;
  sourceType: string;
  category: string;
  tags: string[];
  relevanceScore: number | null;
  metadata: Record<string, unknown>;
  createdAt: number;
}

interface KnowledgeBase {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  status: string;
  topicCount: number;
  entryCount: number;
  lastResearchedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

interface ResearchEvent {
  type: string;
  topic?: string;
  query?: string;
  index?: number;
  total?: number;
  count?: number;
  totalSoFar?: number;
  totalTopics?: number;
  totalEntries?: number;
  message?: string;
  error?: string;
}

const DEPTH_OPTIONS = [
  { value: "quick", label: "Quick", description: "1 query per topic, fast results" },
  { value: "standard", label: "Standard", description: "3 queries per topic, balanced" },
  { value: "deep", label: "Deep", description: "5 queries per topic, thorough" },
];

const CATEGORY_COLORS: Record<string, string> = {
  "best-practices": "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  "architecture": "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
  "ui-ux": "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300",
  "performance": "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  "security": "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
  "api-design": "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  "testing": "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300",
  "seo": "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
  "market-research": "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300",
  "documentation": "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300",
  "tooling": "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300",
  "accessibility": "bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300",
  "general": "bg-slate-100 text-slate-800 dark:bg-slate-900/30 dark:text-slate-300",
};

export default function KnowledgeBasePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { connectionState } = useLLMConnection();
  const isOffline = connectionState === "disconnected";
  const { serperConfigured, serperReachable, cloudActive, cloudReachable, cloudProvider } = useServiceHealth();
  const cloudUnavailable = cloudActive && !cloudReachable;
  const isResearchUnavailable = isOffline || !serperConfigured || !serperReachable;

  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [depth, setDepth] = useState<string>("standard");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [showAddEntry, setShowAddEntry] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualContent, setManualContent] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const [researchEvents, setResearchEvents] = useState<ResearchEvent[]>([]);
  const [isResearching, setIsResearching] = useState(false);

  const { data: kbData, isLoading: kbLoading } = useQuery<{
    knowledgeBase: KnowledgeBase | null;
    isResearching: boolean;
    entryCount: number;
  }>({
    queryKey: ["/api/projects", projectId, "knowledge-base"],
    enabled: !!projectId,
  });

  const { data: entriesData, isLoading: entriesLoading } = useQuery<{
    entries: KBResearchEntry[];
    total: number;
  }>({
    queryKey: ["/api/projects", projectId, "knowledge-base", "entries", categoryFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (categoryFilter && categoryFilter !== "all") params.set("category", categoryFilter);
      const res = await fetch(`/api/projects/${projectId}/knowledge-base/entries?${params}`);
      if (!res.ok) throw new Error("Failed to fetch entries");
      return res.json();
    },
    enabled: !!projectId && !!kbData?.knowledgeBase,
  });

  const { data: topicsData } = useQuery<{ topics: string[] }>({
    queryKey: ["/api/projects", projectId, "knowledge-base", "suggest-topics"],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/knowledge-base/suggest-topics`);
      if (!res.ok) throw new Error("Failed to suggest topics");
      return res.json();
    },
    enabled: !!projectId && !isOffline && !cloudUnavailable,
  });

  const { data: searchResults } = useQuery<{ results: (KBResearchEntry & { score: number })[] }>({
    queryKey: ["/api/projects", projectId, "knowledge-base", "search", searchQuery],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/knowledge-base/search?q=${encodeURIComponent(searchQuery)}`);
      if (!res.ok) throw new Error("Search failed");
      return res.json();
    },
    enabled: !!projectId && searchQuery.length > 2,
  });

  const initMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/projects/${projectId}/knowledge-base`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "knowledge-base"] });
    },
  });

  const researchMutation = useMutation({
    mutationFn: (data: { topics: string[]; depth: string }) =>
      apiRequest("POST", `/api/projects/${projectId}/knowledge-base/research`, data),
    onSuccess: () => {
      setIsResearching(true);
      setResearchEvents([]);
    },
  });

  const invalidateKB = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "knowledge-base"] });
  };

  const addEntryMutation = useMutation({
    mutationFn: (data: { title: string; content: string; sourceUrl?: string }) =>
      apiRequest("POST", `/api/projects/${projectId}/knowledge-base/entries`, data),
    onSuccess: () => {
      invalidateKB();
      setManualTitle("");
      setManualContent("");
      setManualUrl("");
      setShowAddEntry(false);
    },
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (entryId: string) =>
      apiRequest("DELETE", `/api/projects/${projectId}/knowledge-base/entries/${entryId}`),
    onSuccess: () => {
      invalidateKB();
    },
  });

  useEffect(() => {
    if (!isResearching || !projectId) return;

    let es: EventSource | null = null;
    let retryCount = 0;
    const maxRetries = 5;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const EVENT_TYPES = [
      "research_started", "topic_started", "searching", "search_empty",
      "entries_added", "topic_completed", "topic_error", "research_completed", "error"
    ];

    const connect = () => {
      if (closed) return;
      es = new EventSource(`/api/projects/${projectId}/knowledge-base/stream`);

      const handleEvent = (type: string) => (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          const event: ResearchEvent = { type, ...data };
          setResearchEvents(prev => [...prev, event]);

          if (type === "research_completed" || type === "error") {
            setIsResearching(false);
            invalidateKB();
            cleanup();
          }
        } catch (err) {
          console.warn("[knowledge-base] SSE event parse failed (non-blocking)", err);
        }
      };

      EVENT_TYPES.forEach(type => es!.addEventListener(type, handleEvent(type) as EventListener));

      es.onopen = () => {
        retryCount = 0;
      };

      es.onerror = () => {
        es?.close();
        es = null;
        if (closed) return;
        if (retryCount < maxRetries) {
          const delay = Math.min(1000 * Math.pow(2, retryCount), 16000);
          retryCount++;
          retryTimeout = setTimeout(connect, delay);
        } else {
          setIsResearching(false);
          invalidateKB();
        }
      };
    };

    const cleanup = () => {
      closed = true;
      if (retryTimeout) clearTimeout(retryTimeout);
      es?.close();
      es = null;
    };

    connect();

    return cleanup;
  }, [isResearching, projectId, queryClient]);

  const handleStartResearch = useCallback(() => {
    if (selectedTopics.length === 0) return;
    researchMutation.mutate({ topics: selectedTopics, depth });
  }, [selectedTopics, depth, researchMutation]);

  const toggleTopic = useCallback((topic: string) => {
    setSelectedTopics(prev =>
      prev.includes(topic) ? prev.filter(t => t !== topic) : [...prev, topic]
    );
  }, []);

  const suggestedTopics = topicsData?.topics || [];
  const entries = searchQuery.length > 2 && searchResults?.results
    ? searchResults.results
    : entriesData?.entries || [];
  const categories = [...new Set(entries.map(e => e.category))].sort();

  if (kbLoading) {
    return (
      <div className="flex items-center justify-center h-screen" data-testid="kb-loading">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" data-testid="knowledge-base-page">
      {(isResearchUnavailable || cloudUnavailable) && (
        <div className="space-y-0 sticky top-0 z-20" data-testid="banner-kb-offline">
          {isOffline && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <span>Research and topic suggestions require an active connection. Existing entries are still available.</span>
            </div>
          )}
          {cloudUnavailable && !isOffline && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <span>{cloudProvider} cloud provider is unreachable. Topic suggestions may be unavailable.</span>
            </div>
          )}
          {!isOffline && !serperConfigured && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <span>Web research requires a Serper API key. Configure one in Settings. Existing entries are still available.</span>
            </div>
          )}
          {!isOffline && serperConfigured && !serperReachable && (
            <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs">
              <span>Serper web search is currently unreachable. Existing entries are still available.</span>
            </div>
          )}
        </div>
      )}
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center gap-3 sm:gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/")}
            data-testid="button-back"
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back
          </Button>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <BookOpen className="h-5 w-5 shrink-0 text-primary" />
            <h1 className="text-lg font-semibold leading-snug" data-testid="text-kb-title">Knowledge Base</h1>
          </div>
          {kbData?.knowledgeBase && (
            <Badge variant="secondary" className="text-xs" data-testid="badge-entry-count">
              {kbData.entryCount} {kbData.entryCount === 1 ? "entry" : "entries"}
            </Badge>
          )}
          <div className="flex w-full items-center justify-end gap-2 sm:ml-auto sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAddEntry(!showAddEntry)}
              data-testid="button-add-entry"
            >
              <Plus className="h-4 w-4 mr-1" />
              Add Entry
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {!kbData?.knowledgeBase ? (
          <Card className="rounded-2xl" data-testid="card-empty-state">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center space-y-4">
              <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                <BookOpen className="h-8 w-8 text-primary" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold" data-testid="text-empty-title">Build Your Project Knowledge Base</h2>
                <p className="text-sm text-muted-foreground max-w-md">
                  Research topics relevant to your project. The AI will search the web, extract
                  key findings, and store structured knowledge that informs code generation.
                </p>
              </div>
              <Button
                onClick={() => initMutation.mutate()}
                disabled={initMutation.isPending}
                className="rounded-lg"
                data-testid="button-initialize-kb"
              >
                {initMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-2" />
                )}
                Start your first research
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="rounded-2xl" data-testid="card-research-panel">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Research Topics
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2" data-testid="topic-chips">
                  {(isOffline || cloudUnavailable) && suggestedTopics.length === 0 && (
                    <p className="text-xs text-muted-foreground" data-testid="text-topics-unavailable">
                      Topic suggestions require an active AI connection.
                    </p>
                  )}
                  {suggestedTopics.map((topic) => (
                    <button
                      key={topic}
                      onClick={() => toggleTopic(topic)}
                      className={`px-3 py-1.5 rounded-lg text-sm transition-all duration-200 border ${
                        selectedTopics.includes(topic)
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-muted/50 text-muted-foreground border-border hover:bg-muted"
                      }`}
                      data-testid={`topic-chip-${topic.replace(/\s+/g, "-").toLowerCase()}`}
                    >
                      {selectedTopics.includes(topic) && <Check className="h-3 w-3 inline mr-1" />}
                      {topic}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <Select value={depth} onValueChange={setDepth}>
                    <SelectTrigger className="w-full sm:w-40 rounded-lg" data-testid="select-depth">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {DEPTH_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          <span className="flex items-center gap-2">
                            <Zap className="h-3 w-3" />
                            {opt.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    onClick={handleStartResearch}
                    disabled={selectedTopics.length === 0 || isResearching || researchMutation.isPending || isResearchUnavailable}
                    className="w-full sm:w-auto rounded-lg"
                    data-testid="button-start-research"
                  >
                    {isResearching ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <Globe className="h-4 w-4 mr-2" />
                    )}
                    {isResearching ? "Researching..." : `Research ${selectedTopics.length} topic${selectedTopics.length !== 1 ? "s" : ""}`}
                  </Button>
                </div>

                {researchEvents.length > 0 && (
                  <div className="rounded-xl bg-muted/30 border p-3 max-h-48 overflow-y-auto space-y-1" data-testid="research-progress">
                    {researchEvents.map((event, i) => (
                      <div key={i} className="text-xs text-muted-foreground flex items-start gap-2">
                        <span className="text-primary/60 shrink-0">
                          {event.type === "research_completed" ? (
                            <Check className="h-3 w-3 text-green-500" />
                          ) : event.type === "error" || event.type === "topic_error" ? (
                            <X className="h-3 w-3 text-red-500" />
                          ) : (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                        </span>
                        <span>
                          {event.type === "research_started" && `Starting research on ${event.totalTopics} topics`}
                          {event.type === "topic_started" && `Researching: ${event.topic} (${(event.index ?? 0) + 1}/${event.total})`}
                          {event.type === "searching" && `Searching: "${event.query}"`}
                          {event.type === "entries_added" && `Added ${event.count} entries (${event.totalSoFar} total)`}
                          {event.type === "topic_completed" && `Completed: ${event.topic}`}
                          {event.type === "research_completed" && `Research complete: ${event.totalEntries} entries from ${event.totalTopics} topics`}
                          {event.type === "error" && `Error: ${event.message}`}
                          {event.type === "topic_error" && `Error on ${event.topic}: ${event.error}`}
                          {event.type === "search_empty" && `No results for: "${event.query}"`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {showAddEntry && (
              <Card className="rounded-2xl" data-testid="card-add-entry">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Plus className="h-4 w-4" />
                    Add Manual Entry
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Input
                    placeholder="Entry title"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className="rounded-lg"
                    data-testid="input-manual-title"
                  />
                  <Textarea
                    placeholder="Content or notes..."
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    rows={4}
                    className="rounded-lg resize-none"
                    data-testid="input-manual-content"
                  />
                  <Input
                    placeholder="Source URL (optional)"
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    className="rounded-lg"
                    data-testid="input-manual-url"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      onClick={() => {
                        if (!manualTitle || !manualContent) return;
                        addEntryMutation.mutate({
                          title: manualTitle,
                          content: manualContent,
                          sourceUrl: manualUrl || undefined,
                        });
                      }}
                      disabled={!manualTitle || !manualContent || addEntryMutation.isPending}
                      size="sm"
                      className="rounded-lg"
                      data-testid="button-save-entry"
                    >
                      {addEntryMutation.isPending ? (
                        <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4 mr-1" />
                      )}
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAddEntry(false)}
                      className="rounded-lg"
                      data-testid="button-cancel-entry"
                    >
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative min-w-0 w-full sm:flex-1 sm:max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search entries..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 rounded-lg"
                  data-testid="input-search-entries"
                />
              </div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-full sm:w-44 rounded-lg" data-testid="select-category-filter">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {entriesLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : entries.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="Your knowledge base is empty"
                description="Research a topic above and entries will appear here."
                testId="text-no-entries"
              />
            ) : (
               <div className="grid min-w-0 grid-cols-1 gap-3" data-testid="entries-list">
                {entries.map((entry) => (
                   <Card key={entry.id} className="min-w-0 rounded-2xl group" data-testid={`card-entry-${entry.id}`}>
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                             <h3 className="min-w-0 text-sm font-medium truncate" title={entry.title} data-testid={`text-entry-title-${entry.id}`}>
                              {entry.title}
                            </h3>
                            <Badge
                              variant="secondary"
                              className={`text-xs shrink-0 ${CATEGORY_COLORS[entry.category] || CATEGORY_COLORS.general}`}
                            >
                              {entry.category.replace(/-/g, " ")}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2 mb-2">
                            {entry.summary || entry.content.substring(0, 200)}
                          </p>
                          <div className="flex items-center gap-2 flex-wrap">
                            {entry.sourceUrl && (
                              <a
                                href={entry.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-primary/70 hover:text-primary flex items-center gap-1 transition-colors"
                                data-testid={`link-source-${entry.id}`}
                              >
                                <ExternalLink className="h-3 w-3" />
                                Source
                              </a>
                            )}
                            {(entry.tags || []).slice(0, 3).map((tag) => (
                              <span key={tag} className="text-xs text-muted-foreground flex items-center gap-0.5">
                                <Tag className="h-2.5 w-2.5" />
                                {tag}
                              </span>
                            ))}
                            {entry.relevanceScore != null && (
                              <span className="text-xs text-muted-foreground ml-auto">
                                Score: {entry.relevanceScore.toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                          onClick={() => deleteEntryMutation.mutate(entry.id)}
                          data-testid={`button-delete-entry-${entry.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
