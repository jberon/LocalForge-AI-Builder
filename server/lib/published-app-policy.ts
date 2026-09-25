import type { Response } from "express";

// Published HTML is arbitrary generated code. CSP sandbox applies even on a
// top-level visit, giving it an opaque origin rather than the LocalForge host.
export const PUBLISHED_APP_CSP = [
  "sandbox allow-scripts allow-forms",
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' https://unpkg.com/react@18/umd/react.production.min.js https://unpkg.com/react-dom@18/umd/react-dom.production.min.js https://unpkg.com/@babel/standalone/babel.min.js https://cdn.tailwindcss.com https://cdn.jsdelivr.net/npm/lucide-react@0.400.0/dist/umd/lucide-react.min.js https://cdn.jsdelivr.net/npm/recharts@2.10.3/umd/Recharts.min.js https://cdn.jsdelivr.net/npm/framer-motion@11.0.0/dist/framer-motion.js https://cdn.jsdelivr.net/npm/axios@1.7.0/dist/axios.min.js https://cdn.jsdelivr.net/npm/date-fns@3.6.0/cdn.min.js https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "navigate-to 'none'",
].join("; ");

export function setPublishedAppPolicy(res: Response): void {
  res.setHeader("Content-Security-Policy", PUBLISHED_APP_CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
}