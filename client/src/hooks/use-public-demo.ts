import { useEffect, useState } from "react";

export type PublicDemoFeature = "self-edit" | "git" | "deploy" | "local-build" | "native-export" | "runtime";

export interface PublicDemoStatus {
  publicDemo: boolean;
  blockedFeatures: PublicDemoFeature[];
  message?: string;
  limits?: { maxProjects: number };
}

const LOCAL_STATUS: PublicDemoStatus = { publicDemo: false, blockedFeatures: [] };

let cached: PublicDemoStatus | null = null;
let pending: Promise<PublicDemoStatus> | null = null;

function loadStatus(): Promise<PublicDemoStatus> {
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = fetch("/api/visitor/status", { credentials: "include" })
      .then(res => (res.ok ? res.json() : LOCAL_STATUS))
      .then((data: PublicDemoStatus) => {
        cached = {
          publicDemo: !!data?.publicDemo,
          blockedFeatures: Array.isArray(data?.blockedFeatures) ? data.blockedFeatures : [],
          message: data?.message,
          limits: data?.limits,
        };
        return cached;
      })
      .catch(() => LOCAL_STATUS);
  }
  return pending;
}

/** Test helper. */
export function __setPublicDemoStatusForTests(status: PublicDemoStatus | null) {
  cached = status;
  pending = null;
}

/**
 * Whether this is the published public demo, where server-acting and
 * owner-account tools are unavailable. Locally this is always false.
 * Uses no React context so it works in any component tree.
 */
export function usePublicDemo() {
  const [status, setStatus] = useState<PublicDemoStatus>(cached ?? LOCAL_STATUS);
  const [ready, setReady] = useState(cached !== null);
  useEffect(() => {
    if (cached) return;
    let active = true;
    loadStatus().then(next => {
      if (!active) return;
      setStatus(next);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);
  return {
    ...status,
    ready,
    isBlocked: (feature: PublicDemoFeature) => status.blockedFeatures.includes(feature),
  };
}
