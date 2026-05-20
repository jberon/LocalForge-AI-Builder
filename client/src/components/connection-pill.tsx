import { useState } from "react";
import { useLocation } from "wouter";
import { Cloud, FlaskConical, Cpu, Loader2, WifiOff, ExternalLink } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ConnectionState, ActiveProvider } from "@/hooks/use-llm-connection";

interface ConnectionPillProps {
  /** Authoritative connection state from the LLM connection hook. */
  state: ConnectionState;
  /** Authoritative provider from the LLM connection hook. */
  provider: ActiveProvider;
  /** True when test-mode (cloud) is active. Used for icon/label only. */
  testModeActive?: boolean;
  testModeConnected?: boolean;
  loadedModel?: string | null;
  endpoint?: string | null;
  /** Optional throughput indicator (tokens per second). Rendered as the
   *  "Speed" row; if absent the row is omitted. */
  tokensPerSecond?: number | null;
  /** Optional measured latency in ms — preferred over tokensPerSecond when
   *  both are present. */
  latencyMs?: number | null;
  onOpenSettings?: () => void;
  className?: string;
  size?: "sm" | "md";
}

function providerLabel(provider: ActiveProvider, testModeActive: boolean): string {
  if (testModeActive) return "Cloud AI";
  if (provider === "cloud") return "Cloud AI";
  if (provider === "local") return "LM Studio";
  return "AI";
}

export function ConnectionPill({
  state,
  provider,
  testModeActive = false,
  testModeConnected = false,
  loadedModel,
  endpoint,
  tokensPerSecond,
  latencyMs,
  onOpenSettings,
  className,
  size = "md",
}: ConnectionPillProps) {
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);

  const label =
    state === "connected"
      ? providerLabel(provider, testModeActive)
      : state === "reconnecting"
        ? "Reconnecting"
        : state === "checking"
          ? "Checking"
          : "Offline";

  const Icon =
    testModeActive ? FlaskConical : provider === "cloud" ? Cloud : Cpu;

  const tone =
    state === "connected"
      ? "ok"
      : state === "reconnecting" || state === "checking"
        ? "warn"
        : "bad";

  const toneClasses = {
    ok: "bg-emerald-500/8 text-foreground/80 border-emerald-500/20 hover:bg-emerald-500/12",
    warn: "bg-amber-500/8 text-foreground/80 border-amber-500/20 hover:bg-amber-500/12",
    bad: "bg-rose-500/8 text-foreground/80 border-rose-500/20 hover:bg-rose-500/12",
  }[tone];

  const dotClass = {
    ok: "bg-emerald-500",
    warn: "bg-amber-500",
    bad: "bg-rose-500",
  }[tone];

  const sizing =
    size === "sm"
      ? "h-6 px-2 text-[11px] gap-1.5"
      : "h-7 px-2.5 text-xs gap-1.5";

  const handleChange = () => {
    setOpen(false);
    if (onOpenSettings) {
      onOpenSettings();
    } else {
      navigate("/settings");
    }
  };

  const detailProvider = providerLabel(provider, testModeActive);
  const showLatency = typeof latencyMs === "number" && latencyMs >= 0;
  const showSpeed = !showLatency && typeof tokensPerSecond === "number" && tokensPerSecond > 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`AI connection: ${label}`}
          className={cn(
            "inline-flex items-center rounded-full border backdrop-blur-md transition-all duration-200",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            toneClasses,
            sizing,
            className,
          )}
          data-testid="connection-pill"
        >
          <span className="relative flex items-center justify-center">
            {state === "reconnecting" || state === "checking" ? (
              <Loader2 className="h-3 w-3 animate-spin text-amber-500" />
            ) : state === "disconnected" ? (
              <WifiOff className="h-3 w-3 text-rose-500" />
            ) : (
              <>
                <span className={cn("h-1.5 w-1.5 rounded-full", dotClass)} />
                <span
                  className={cn(
                    "absolute h-1.5 w-1.5 rounded-full opacity-60 animate-ping",
                    dotClass,
                  )}
                />
              </>
            )}
          </span>
          <Icon className="h-3 w-3 opacity-70" />
          <span className="font-medium">{label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        sideOffset={8}
        align="end"
        className="w-72 p-0 overflow-hidden rounded-xl border border-border/60 bg-popover/95 backdrop-blur-xl shadow-lg"
        data-testid="connection-pill-popover"
      >
        <div>
          <div className="px-4 pt-3.5 pb-3 border-b border-border/40">
            <div className="flex items-center gap-2">
              <span className={cn("h-1.5 w-1.5 rounded-full", dotClass)} />
              <span className="text-sm font-medium text-foreground">
                {state === "connected"
                  ? `Connected to ${detailProvider}`
                  : state === "disconnected"
                    ? `${detailProvider} is offline`
                    : `${state === "reconnecting" ? "Reconnecting" : "Checking"} ${detailProvider}`}
              </span>
            </div>
            {state === "disconnected" && (
              <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
                AI features are unavailable until the connection is restored.
              </p>
            )}
          </div>
          <div className="px-4 py-3 space-y-2 text-xs">
            <Row label="Provider" value={detailProvider} />
            {loadedModel && <Row label="Model" value={loadedModel} mono />}
            {endpoint && !testModeActive && (
              <Row label="Endpoint" value={endpoint} mono truncate />
            )}
            {showLatency && (
              <Row label="Latency" value={`${Math.round(latencyMs!)} ms`} />
            )}
            {showSpeed && (
              <Row
                label="Speed"
                value={`${tokensPerSecond!.toFixed(tokensPerSecond! < 10 ? 1 : 0)} tok/s`}
              />
            )}
            {testModeActive && (
              <Row
                label="Mode"
                value={testModeConnected ? "Test mode (active)" : "Test mode (initializing)"}
              />
            )}
          </div>
          <button
            type="button"
            onClick={handleChange}
            className="flex items-center justify-between w-full px-4 py-2.5 text-xs font-medium text-foreground/80 hover:text-foreground hover:bg-muted/60 transition-colors border-t border-border/40"
            data-testid="button-connection-pill-change"
          >
            <span>Change AI provider</span>
            <ExternalLink className="h-3 w-3 opacity-60" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Row({
  label,
  value,
  mono,
  truncate,
}: {
  label: string;
  value: string;
  mono?: boolean;
  truncate?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span
        className={cn(
          "text-foreground/90 text-right min-w-0",
          mono && "font-mono text-[11px]",
          truncate && "truncate",
        )}
        title={truncate ? value : undefined}
      >
        {value}
      </span>
    </div>
  );
}
