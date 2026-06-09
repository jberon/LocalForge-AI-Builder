import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import type { BusinessHubEvent } from "@/hooks/use-business-hub-stream";

interface ActivityFeedProps {
  events: BusinessHubEvent[];
  activities: Array<{
    id: string;
    executiveId: string;
    phase: string;
    action: string;
    category: string | null;
    createdAt: number;
  }>;
}

const PHASE_COLORS: Record<string, string> = {
  research: "bg-blue-500/10 text-blue-500",
  strategy: "bg-purple-500/10 text-purple-500",
  marketing: "bg-pink-500/10 text-pink-500",
  growth: "bg-green-500/10 text-green-500",
  finance: "bg-yellow-500/10 text-yellow-500",
  review: "bg-orange-500/10 text-orange-500",
};

const EXEC_EMOJIS: Record<string, string> = {
  ceo: "👔",
  cmo: "📣",
  cfo: "💰",
  "head-of-growth": "🚀",
  "head-of-product-marketing": "✨",
};

export function ActivityFeed({ events, activities }: ActivityFeedProps) {
  const recentEvents = events.filter(e =>
    e.type === "executive_complete" || e.type === "phase_change" || e.type === "deliverable_created"
  ).slice(-20);

  return (
    <ScrollArea className="h-full">
      <div className="space-y-2 p-1">
        {recentEvents.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Live</h4>
            {recentEvents.map((event, i) => (
              <LiveEventItem key={`live-${i}`} event={event} />
            ))}
          </div>
        )}

        {activities.length > 0 && (
          <div className="space-y-1.5 mt-3">
            <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">History</h4>
            {activities.map((activity) => (
              <div
                key={activity.id}
                className="flex items-start gap-2 p-2 rounded-md bg-muted/30 text-sm"
                data-testid={`activity-${activity.id}`}
              >
                <span className="text-base shrink-0">{EXEC_EMOJIS[activity.executiveId] || "🤖"}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm line-clamp-2">{activity.action}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="secondary" className={`text-[10px] py-0 ${PHASE_COLORS[activity.phase] || ""}`}>
                      {activity.phase}
                    </Badge>
                    {activity.category && (
                      <span className="text-[10px] text-muted-foreground">{activity.category}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {recentEvents.length === 0 && activities.length === 0 && (
          <div className="text-center py-8 text-sm text-muted-foreground">
            No activity yet. Start the executive team to begin.
          </div>
        )}
      </div>
    </ScrollArea>
  );
}

function LiveEventItem({ event }: { event: BusinessHubEvent }) {
  const data = event.data;

  if (event.type === "phase_change") {
    return (
      <div className="flex items-center gap-2 p-2 rounded-md border border-primary/20 bg-primary/5">
        <Badge className={`text-[10px] ${PHASE_COLORS[data.phase as string] || ""}`}>
          {(data.phase as string)?.toUpperCase()}
        </Badge>
        <span className="text-xs text-muted-foreground">Phase started (Iteration {data.iteration as number})</span>
      </div>
    );
  }

  if (event.type === "executive_complete") {
    return (
      <div className="flex items-start gap-2 p-2 rounded-md bg-muted/50">
        <span className="text-base shrink-0">{EXEC_EMOJIS[data.executiveId as string] || "🤖"}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm">{data.action as string}</p>
          {!!data.summary && (
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{data.summary as string}</p>
          )}
        </div>
      </div>
    );
  }

  if (event.type === "deliverable_created") {
    return (
      <div className="flex items-center gap-2 p-2 rounded-md border border-green-500/20 bg-green-500/5">
        <span className="text-base">📄</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{data.title as string}</p>
          <span className="text-[10px] text-muted-foreground">{data.type as string}</span>
        </div>
      </div>
    );
  }

  return null;
}
