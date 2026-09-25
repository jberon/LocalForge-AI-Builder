import { useMemo, useRef, useEffect } from "react";
import { starterStorageBootstrap } from "./starter-storage-bridge";
import { PREVIEW_CSP_META } from "./preview-csp";

export function processCodeForPreview(rawCode: string): string {
  let processed = rawCode;
  processed = processed.replace(/^\s*import\s+.*from\s+['"][^'"]+['"];?\s*$/gm, '');
  processed = processed.replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');
  processed = processed.replace(/^\s*(?:const|let|var)\s+\w+\s*=\s*require\s*\([^)]+\)\s*;?\s*$/gm, '');
  processed = processed.replace(/^\s*export\s+default\s+(\w+);?\s*$/gm, '');
  processed = processed.replace(/^\s*export\s+default\s+function\s+/gm, 'function ');
  processed = processed.replace(/^\s*export\s+default\s+class\s+/gm, 'class ');
  processed = processed.replace(/^\s*export\s+(?:const|function|class|let|var)\s+/gm, (match) => match.replace('export ', ''));

  processed = processed.replace(/^\s*(?:const|let|var)\s+\w+\s*=\s*ReactDOM\s*\.\s*createRoot\s*\([^)]*\)\s*;?\s*$/gm, '');
  processed = processed.replace(/^\s*\w+\s*\.\s*render\s*\(\s*<[^>]+\/?\s*>\s*\)\s*;?\s*$/gm, '');
  processed = processed.replace(/ReactDOM\s*\.\s*createRoot\s*\([^)]*\)\s*\.\s*render\s*\([^)]*\)\s*;?/g, '');
  processed = processed.replace(/ReactDOM\s*\.\s*render\s*\([^)]*\)\s*;?/g, '');

  const appMatch = processed.match(/(?:function|const)\s+([A-Z][a-zA-Z0-9]*)\b/);
  const componentName = /(?:function|const)\s+App\b/.test(processed) ? "App" : appMatch ? appMatch[1] : null;
  // An inline mount can survive snippet normalization (nested getElementById
  // calls in particular). Do not create two roots on the same container.
  const alreadyRenders = /ReactDOM\s*\.\s*createRoot\s*\(/.test(processed)
    && /\.render\s*\(/.test(processed);
  if (componentName && !alreadyRenders) {
    processed += `\n\nconst root = ReactDOM.createRoot(document.getElementById('root'));\nroot.render(React.createElement(${componentName}));`;
  }

  return processed;
}

function buildConsoleInterceptor(nonce: string): string {
  return `
    (function() {
      const NONCE = '${nonce}';
      const originalConsole = {
        log: console.log,
        warn: console.warn,
        error: console.error,
        info: console.info
      };
      
      function sendToParent(level, args) {
        try {
          const message = args.map(arg => {
            if (typeof arg === 'object') {
              try { return JSON.stringify(arg, null, 2); }
              catch { return String(arg); }
            }
            return String(arg);
          }).join(' ');
          window.parent.postMessage({ type: 'console', level, message, nonce: NONCE }, '*');
        } catch(e) { originalConsole.warn('Preview panel postMessage error:', e); }
      }
      
      console.log = function(...args) { sendToParent('log', args); originalConsole.log.apply(console, args); };
      console.warn = function(...args) { sendToParent('warn', args); originalConsole.warn.apply(console, args); };
      console.error = function(...args) { sendToParent('error', args); originalConsole.error.apply(console, args); };
      console.info = function(...args) { sendToParent('info', args); originalConsole.info.apply(console, args); };
      
      window.onerror = function(message, source, lineno, colno, error) {
        sendToParent('error', [message + ' at line ' + lineno + (error && error.stack ? '\\nStack: ' + error.stack : '')]);
        return false;
      };
      window.addEventListener('unhandledrejection', function(e) {
        var reason = e.reason;
        var msg = reason instanceof Error ? reason.message : String(reason);
        var stack = reason instanceof Error ? reason.stack : '';
        sendToParent('error', ['Unhandled Promise Rejection: ' + msg + (stack ? '\\nStack: ' + stack : '')]);
      });
      window.__testErrors = [];
      var origError = console.error;
      var trackErrors = function() {
        var args = Array.prototype.slice.call(arguments);
        window.__testErrors.push(args.map(String).join(' '));
        origError.apply(console, args);
      };
      console.error = trackErrors;
      window.addEventListener('message', function(e) {
        if (e.data && e.data.type === 'run-test' && e.data.script) {
          try {
            var fn = new Function(e.data.script);
            fn();
          } catch(err) {
            window.parent.postMessage({
              type: 'test-result',
              scenarioId: e.data.scenarioId || '',
              passed: false,
              errors: ['Test execution error: ' + (err.message || err)],
              details: []
            }, '*');
          }
        }
      });
    })();
    `;
}

export function usePreviewDataUrl(localCode: string, nonce: string, isFirstPartyStarter = false): {
  previewDataUrl: string;
  previewStorageCapability: string;
} {
  const previewBlobUrlRef = useRef<string>("");

  useEffect(() => {
    return () => {
      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = "";
      }
    };
  }, []);

  const previewDataUrl = useMemo(() => {
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = "";
    }
    if (!localCode) return { previewDataUrl: "", previewStorageCapability: "" };

    // New secret for each generated document, distinct from the console nonce.
    // Never send it in a window message or in the candidate port grant.
    const previewStorageCapability = isFirstPartyStarter ? crypto.randomUUID() : "";
    const consoleInterceptor = buildConsoleInterceptor(nonce);
    const previewCode = processCodeForPreview(localCode);

    const wrappedCode = `
const { useState, useEffect, useRef, useCallback, useMemo, useReducer, useContext, createContext, Fragment, memo, forwardRef, useId, lazy, Suspense, useLayoutEffect, useTransition, useDeferredValue } = React;

try {
${previewCode}
} catch (err) {
  console.error('App Error:', err.message || err);
  const root = document.getElementById('root');
  if (root) {
    root.innerHTML = '<div style="padding: 20px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #991b1b;"><h3 style="margin: 0 0 8px 0;">Error in Generated Code</h3><pre style="margin: 0; white-space: pre-wrap; font-size: 14px;">' + (err.message || err) + '</pre></div>';
  }
}
`;

    const safeCode = wrappedCode.replace(/<\/script>/gi, '<\\/script>');
    const safeConsole = consoleInterceptor.replace(/<\/script>/gi, '<\\/script>');

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${PREVIEW_CSP_META}
  ${isFirstPartyStarter ? `<script>${starterStorageBootstrap(previewStorageCapability).replace(/<\/script>/gi, '<\\/script>')}</script>` : ""}
  <script>${safeConsole}</script>
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/recharts@2.10.3/umd/Recharts.min.js"></script>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 16px; background: white; }
    * { box-sizing: border-box; }
    .error-display { padding: 20px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; color: #991b1b; }
    .error-display h3 { margin: 0 0 8px 0; }
    .error-display pre { margin: 0; white-space: pre-wrap; font-size: 14px; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script type="text/babel">${safeCode}</script>
  <script>
    window.addEventListener('error', function(e) {
      if (e.message && (e.message.includes('Babel') || e.message.includes('SyntaxError'))) {
        var root = document.getElementById('root');
        if (root && !root.innerHTML.trim()) {
          root.innerHTML = '<div class="error-display"><h3>Syntax Error in Generated Code</h3><pre>' + e.message + '</pre></div>';
        }
      }
    });
  </script>
</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    previewBlobUrlRef.current = url;
    return { previewDataUrl: url, previewStorageCapability };
  }, [localCode, nonce, isFirstPartyStarter]);

  return previewDataUrl;
}
