// Sandboxed generated documents have an opaque origin. Network access is
// limited to the exact library scripts used by the legacy preview renderer.
export const PREVIEW_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://unpkg.com/react@18/umd/react.development.js https://unpkg.com/react-dom@18/umd/react-dom.development.js https://unpkg.com/@babel/standalone/babel.min.js https://cdn.jsdelivr.net/npm/chart.js https://cdn.jsdelivr.net/npm/recharts@2.10.3/umd/Recharts.min.js",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "navigate-to 'none'",
].join("; ");

export const PREVIEW_CSP_META = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;