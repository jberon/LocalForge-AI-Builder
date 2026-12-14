import { useEffect } from "react";
import { Wifi, WifiOff, Loader2, X, RefreshCw, KeyRound } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { usePublicDemo } from "@/hooks/use-public-demo";

export const PUBLIC_DEMO_CONNECT_MESSAGE = "Public demo. Add your own API key in Settings to build. Only your builds use it.";
export const CLOUD_SETTINGS_HREF = "/settings?tab=cloud";
import type { ConnectionState, ActiveProvider } from "@/hooks/use-llm-connection";

interface ConnectionStatusBannerProps {
  connectionState: ConnectionState;
  activeProvider: ActiveProvider;
  wasReconnected: boolean;
  dismissReconnected: () => void;
  onRetry: () => void;
  testModeActive: boolean;
  testModeConnected: boolean;
}

function getProviderLabel(provider: ActiveProvider, testModeActive: boolean): string {
  if (testModeActive) return "Cloud AI";
  if (provider === "cloud") return "Cloud AI";
  return "LM Studio";
}

export function ConnectionStatusBanner({
  connectionState,
  activeProvider,
  wasReconnected,
  dismissReconnected,
  onRetry,
  testModeActive,
  testModeConnected,
}: ConnectionStatusBannerProps) {
  const label = getProviderLabel(activeProvider, testModeActive);
  const { publicDemo } = usePublicDemo();

  useEffect(() => {
    if (wasReconnected) {
      const timer = setTimeout(dismissReconnected, 5000);
      return () => clearTimeout(timer);
    }
  }, [wasReconnected, dismissReconnected]);

  if (wasReconnected) {
    return (
      <div
        className="flex items-center justify-center gap-2 px-3 py-1 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs animate-in slide-in-from-top duration-300"
        data-testid="banner-reconnected"
      >
        <Wifi className="h-3 w-3" />
        <span>Connection restored</span>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 ml-1 hover:bg-emerald-500/10"
          onClick={dismissReconnected}
          data-testid="button-dismiss-reconnected"
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
    );
  }

  if (connectionState === "disconnected" && publicDemo) {
    return (
      <div
        className="flex items-center justify-center gap-2 px-3 py-1.5 bg-primary/5 border-b border-primary/15 text-foreground text-xs"
        data-testid="banner-public-demo"
      >
        <KeyRound className="h-3 w-3 shrink-0 text-primary" />
        <Link
          href={CLOUD_SETTINGS_HREF}
          className="underline-offset-4 hover:underline"
          data-testid="link-public-demo-cloud-settings"
        >
          {PUBLIC_DEMO_CONNECT_MESSAGE}
        </Link>
      </div>
    );
  }

  if (connectionState === "disconnected") {
    return (
      <div
        className="flex items-center justify-center gap-2 px-3 py-1 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs"
        data-testid="banner-disconnected"
      >
        <WifiOff className="h-3 w-3" />
        <span>{label} is not connected. AI features are unavailable.</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-5 px-2 text-xs hover:bg-amber-500/10"
          onClick={onRetry}
          data-testid="button-retry-connection"
        >
          <RefreshCw className="h-3 w-3 mr-1" />
          Retry
        </Button>
      </div>
    );
  }

  if (connectionState === "reconnecting") {
    return (
      <div
        className="flex items-center justify-center gap-2 px-3 py-1 bg-blue-500/10 border-b border-blue-500/20 text-blue-700 dark:text-blue-400 text-xs"
        data-testid="banner-reconnecting"
      >
        <Loader2 className="h-3 w-3 animate-spin" />
        <span>Reconnecting to {label}...</span>
      </div>
    );
  }

  if (connectionState === "checking") {
    return (
      <div
        className="flex items-center justify-center gap-1.5 px-3 py-1 border-b border-border/20 text-muted-foreground text-xs"
        data-testid="banner-checking"
      >
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        <span>Checking connection...</span>
      </div>
    );
  }

  return null;
}
