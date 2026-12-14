import { useQuery } from "@tanstack/react-query";
import { usePublicDemo } from "@/hooks/use-public-demo";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Loader2, AlertCircle, Cloud } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface DeployStatusResponse {
  hasDeployment: boolean;
  status?: string;
  provider?: string;
  url?: string;
  deployId?: string;
  updatedAt?: number;
}

const statusStyles: Record<string, { label: string; dotColor: string; badgeClass: string; icon: typeof CheckCircle2 }> = {
  live: {
    label: "Live",
    dotColor: "bg-emerald-500",
    badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    icon: CheckCircle2,
  },
  deploying: {
    label: "Deploying",
    dotColor: "bg-yellow-500",
    badgeClass: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/20",
    icon: Loader2,
  },
  building: {
    label: "Building",
    dotColor: "bg-blue-500",
    badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
    icon: Loader2,
  },
  uploading: {
    label: "Uploading",
    dotColor: "bg-blue-500",
    badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
    icon: Loader2,
  },
  pending: {
    label: "Pending",
    dotColor: "bg-yellow-500",
    badgeClass: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-500/20",
    icon: Loader2,
  },
  failed: {
    label: "Failed",
    dotColor: "bg-red-500",
    badgeClass: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    icon: AlertCircle,
  },
};

export function DeployStatusBadge({ projectId }: { projectId: string }) {
  const { ready, isBlocked } = usePublicDemo();
  if (!ready || isBlocked("deploy")) return null;
  return <DeployStatusBadgeInner projectId={projectId} />;
}

function DeployStatusBadgeInner({ projectId }: { projectId: string }) {
  const { data } = useQuery<DeployStatusResponse>({
    queryKey: ["/api/deploy", projectId, "deploy-status"],
    queryFn: async () => {
      const res = await fetch(`/api/deploy/${projectId}/deploy-status`);
      return res.json();
    },
    refetchInterval: 10000,
    staleTime: 5000,
  });

  if (!data?.hasDeployment) return null;

  const status = data.status || "pending";
  const config = statusStyles[status] || statusStyles.pending;
  const Icon = config.icon;
  const isAnimating = status !== "live" && status !== "failed";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className={`${config.badgeClass} border cursor-default transition-colors duration-200`}
          data-testid="badge-header-deploy-status"
        >
          <Icon className={`h-3 w-3 mr-1 ${isAnimating ? "animate-spin" : ""}`} />
          {config.label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        <div className="text-xs">
          <p className="font-medium">{data.provider ? `${data.provider} deployment` : "Deployment"}</p>
          {data.url && <p className="text-muted-foreground truncate max-w-[200px]">{data.url}</p>}
          {data.updatedAt && <p className="text-muted-foreground">{new Date(data.updatedAt).toLocaleString()}</p>}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
