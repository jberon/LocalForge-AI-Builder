import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bot, Zap, Lightbulb } from "lucide-react";
import { AGENT_PROMPT_TEMPLATES } from "@shared/agent-types";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface BuildWithAgentButtonProps {
  projectId: string;
  projectName: string;
  variant?: "default" | "ghost" | "outline";
  size?: "default" | "sm" | "icon";
  className?: string;
}

export function BuildWithAgentButton({ projectId, projectName, variant = "default", size = "default", className }: BuildWithAgentButtonProps) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [selectedModel, setSelectedModel] = useState("auto");
  const [launching, setLaunching] = useState(false);
  const { toast } = useToast();

  // Note: /api/v1/agent-queue/* is the preferred versioned path; /api/agent-queue/* is deprecated
  const { data: modelData } = useQuery<{ models: Array<{ id: string; name: string; description: string }>; resources: any }>({
    queryKey: ["/api/agent-queue/models"],
  });

  const { data: knowledgeData } = useQuery<{ insights: any[] }>({
    queryKey: ["/api/agent-queue/knowledge", projectId],
    enabled: !!projectId && open,
  });

  const handleLaunch = async () => {
    if (!prompt.trim()) return;
    setLaunching(true);
    try {
      await apiRequest("POST", "/api/agent-queue/enqueue", {
        projectId,
        projectName,
        prompt: prompt.trim(),
        preferredModel: selectedModel !== "auto" ? selectedModel : undefined,
      });
      toast({ title: "Agent launched", description: `Building ${projectName} with AI agent` });
      setOpen(false);
      setPrompt("");
      setSelectedModel("auto");
    } catch (err) {
      toast({ title: "Launch failed", description: String(err), variant: "destructive" });
    } finally {
      setLaunching(false);
    }
  };

  return (
    <>
      <Button variant={variant} size={size} className={className} aria-label={size === "icon" ? "Build with Agent" : undefined} title={size === "icon" ? "Build with Agent" : undefined} onClick={(e) => { e.stopPropagation(); setOpen(true); }} data-testid={`button-build-agent-${projectId}`}>
        <Bot className={`h-4 w-4 ${size === "icon" ? "" : "mr-1"}`} />
        {size !== "icon" && "Build with Agent"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle data-testid="text-build-agent-title">Build "{projectName}" with Agent</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <Select onValueChange={(templateId) => {
              const t = AGENT_PROMPT_TEMPLATES.find(x => x.id === templateId);
              if (t) setPrompt(t.prompt);
            }}>
              <SelectTrigger data-testid="select-agent-template">
                <SelectValue placeholder="Choose a template..." />
              </SelectTrigger>
              <SelectContent>
                {AGENT_PROMPT_TEMPLATES.map(t => (
                  <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="space-y-1">
              <Label className="text-xs font-medium">Model</Label>
              <Select value={selectedModel} onValueChange={setSelectedModel}>
                <SelectTrigger data-testid="select-model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(modelData?.models || []).map((m) => (
                    <SelectItem key={m.id} value={m.id} data-testid={`select-model-${m.id}`}>
                      <div className="flex items-center gap-2">
                        <span>{m.name}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground" data-testid="text-model-description">
                {modelData?.models?.find((m) => m.id === selectedModel)?.description}
              </p>
            </div>

            <Textarea
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              placeholder="Describe what you want the agent to build..."
              rows={5}
              data-testid="textarea-agent-prompt"
            />

            {(knowledgeData?.insights?.length ?? 0) > 0 && (
              <div className="space-y-1" data-testid="knowledge-insights-section">
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Lightbulb className="h-3 w-3" />
                  <span>Knowledge from similar projects</span>
                </div>
                <div className="text-xs space-y-1">
                  {knowledgeData!.insights.slice(0, 3).map((insight: any, i: number) => (
                    <div key={i} className="flex items-center gap-1 text-muted-foreground flex-wrap" data-testid={`knowledge-insight-${i}`}>
                      <span>Pattern: {insight.category || insight.pattern}</span>
                      {insight.relevanceScore && (
                        <Badge variant="secondary" className="text-[10px]">
                          Score: {Math.round(insight.relevanceScore * 100)}%
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} data-testid="button-cancel-agent">Cancel</Button>
            <Button onClick={handleLaunch} disabled={!prompt.trim() || launching} data-testid="button-launch-agent">
              <Zap className="h-4 w-4 mr-1" />
              {launching ? "Launching..." : "Launch Agent"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
