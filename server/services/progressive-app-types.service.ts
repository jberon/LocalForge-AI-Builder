import { BaseService } from "../lib/base-service";
import { lazyService } from "../lib/lazy-service";
import {
  APP_TYPE_COMPONENT_SYSTEM_PROMPT,
  APP_TYPE_PAGE_SYSTEM_PROMPT,
  APP_TYPE_APP_SYSTEM_PROMPT,
} from "../prompts/app-types";

type AppType = "component" | "page" | "app";

interface AppTypeConfig {
  type: AppType;
  label: string;
  description: string;
  features: string[];
  scaffoldFiles: ScaffoldFile[];
  systemPromptAddition: string;
}

interface ScaffoldFile {
  path: string;
  template: string;
  required: boolean;
}

interface AppTypeDecision {
  type: AppType;
  confidence: number;
  reasoning: string;
  config: AppTypeConfig;
}

const APP_TYPE_CONFIGS: Record<AppType, AppTypeConfig> = {
  component: {
    type: "component",
    label: "Component",
    description: "Single React component with inline styling",
    features: ["Single file output", "Inline styles or Tailwind", "Self-contained state", "CDN preview"],
    scaffoldFiles: [],
    systemPromptAddition: APP_TYPE_COMPONENT_SYSTEM_PROMPT,
  },
  page: {
    type: "page",
    label: "Page",
    description: "Multi-section page with composed components",
    features: ["Multiple composed components", "Shared state", "Section-based layout", "Internal navigation"],
    scaffoldFiles: [],
    systemPromptAddition: APP_TYPE_PAGE_SYSTEM_PROMPT,
  },
  app: {
    type: "app",
    label: "Application",
    description: "Multi-page application with routing and state management",
    features: ["Multiple pages/views", "Client-side routing", "Global state", "Mock API layer", "Component library"],
    scaffoldFiles: [
      { path: "src/App.tsx", template: "app-shell", required: true },
      { path: "src/pages/Home.tsx", template: "page", required: true },
      { path: "src/components/Layout.tsx", template: "layout", required: true },
    ],
    systemPromptAddition: APP_TYPE_APP_SYSTEM_PROMPT,
  },
};

class ProgressiveAppTypesService extends BaseService {
  private static instance: ProgressiveAppTypesService | undefined;

  private constructor() {
    super("ProgressiveAppTypesService");
  }

  static getInstance(): ProgressiveAppTypesService {
    if (!ProgressiveAppTypesService.instance) {
      ProgressiveAppTypesService.instance = new ProgressiveAppTypesService();
    }
    return ProgressiveAppTypesService.instance;
  }

  destroy(): void {}

  protected async doInitialize(): Promise<void> {
    this.log("Progressive app types service initialized");
  }

  protected async doShutdown(): Promise<void> {}

  detectAppType(prompt: string, existingCode?: string): AppTypeDecision {
    const lower = prompt.toLowerCase();
    let componentScore = 0;
    let pageScore = 0;
    let appScore = 0;

    const appKeywords = ["app", "application", "multi-page", "multi page", "website", "web app", "platform", "system", "portal", "dashboard with pages"];
    const pageKeywords = ["page", "landing page", "homepage", "layout", "sections", "header and footer", "full page", "complete page"];
    const componentKeywords = ["component", "widget", "button", "card", "form", "modal", "single", "simple"];

    for (const kw of appKeywords) if (lower.includes(kw)) appScore += 2;
    for (const kw of pageKeywords) if (lower.includes(kw)) pageScore += 2;
    for (const kw of componentKeywords) if (lower.includes(kw)) componentScore += 2;

    if (/\b(route|routing|navigate|navigation)\b/.test(lower)) appScore += 3;
    if (/\b(login|signup|auth|register)\b/.test(lower)) appScore += 2;
    if (/\b(crud|create|read|update|delete)\b/.test(lower)) appScore += 1;
    if (/\b(multiple\s+(pages?|views?|screens?))\b/.test(lower)) appScore += 3;

    if (/\b(hero|section|testimonial|pricing|features|about)\b/.test(lower)) pageScore += 2;
    if (/\b(responsive|mobile.?friendly)\b/.test(lower)) pageScore += 1;

    const requestedComponents = (lower.match(/\b(header|footer|sidebar|navbar|modal|table|chart|form|card|list)\b/g) || []).length;
    if (requestedComponents >= 4) {
      pageScore += 2;
      if (requestedComponents >= 6) appScore += 2;
    }

    if (existingCode && existingCode.length > 0) {
      componentScore += 1;
    }

    const maxScore = Math.max(componentScore, pageScore, appScore);
    let type: AppType;
    let confidence: number;

    if (appScore === maxScore && appScore > 0) {
      type = "app";
      confidence = Math.min(appScore / 10, 1);
    } else if (pageScore === maxScore && pageScore > 0) {
      type = "page";
      confidence = Math.min(pageScore / 8, 1);
    } else {
      type = "component";
      confidence = maxScore === 0 ? 0.5 : Math.min(componentScore / 6, 1);
    }

    return {
      type,
      confidence,
      reasoning: `Detected ${type} based on prompt analysis (component: ${componentScore}, page: ${pageScore}, app: ${appScore})`,
      config: APP_TYPE_CONFIGS[type],
    };
  }

  getConfig(type: AppType): AppTypeConfig {
    return APP_TYPE_CONFIGS[type];
  }

  getSystemPromptForType(type: AppType): string {
    return APP_TYPE_CONFIGS[type].systemPromptAddition;
  }

  getAllTypes(): AppTypeConfig[] {
    return Object.values(APP_TYPE_CONFIGS);
  }

  generateAppScaffold(type: AppType, appName: string, features: string[]): string {
    if (type === "component") return "";
    if (type === "page") return this.generatePageScaffold(appName, features);
    return this.generateFullAppScaffold(appName, features);
  }

  private generatePageScaffold(appName: string, features: string[]): string {
    const sections = features.map(f => {
      const name = f.charAt(0).toUpperCase() + f.slice(1).replace(/\s+/g, "");
      return `function ${name}Section() {\n  return (\n    <section className="py-12 px-4">\n      <h2 className="text-2xl font-bold mb-4">${f}</h2>\n      {/* ${f} content */}\n    </section>\n  );\n}`;
    }).join("\n\n");

    return `// ${appName} - Page Layout\n\n${sections}\n\nfunction App() {\n  return (\n    <div className="min-h-screen bg-gray-50">\n      <header className="bg-white shadow-sm border-b px-6 py-4">\n        <h1 className="text-xl font-bold">${appName}</h1>\n      </header>\n      <main>\n${features.map(f => `        <${f.charAt(0).toUpperCase() + f.slice(1).replace(/\\s+/g, "")}Section />`).join("\n")}\n      </main>\n      <footer className="bg-gray-800 text-white py-8 px-6 text-center text-sm">\n        &copy; ${new Date().getFullYear()} ${appName}\n      </footer>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById('root')).render(<App />);`;
  }

  private generateFullAppScaffold(appName: string, features: string[]): string {
    const pages = features.length > 0 ? features : ["Home", "About"];
    const pageComponents = pages.map(p => {
      const name = p.charAt(0).toUpperCase() + p.slice(1).replace(/\s+/g, "");
      return `function ${name}Page() {\n  return (\n    <div className="p-6">\n      <h2 className="text-2xl font-bold mb-4">${p}</h2>\n      {/* ${p} page content */}\n    </div>\n  );\n}`;
    }).join("\n\n");

    const navItems = pages.map(p => `          <button\n            onClick={() => setPage("${p.toLowerCase()}")}\n            className={\`px-4 py-2 rounded-lg text-sm font-medium \${page === "${p.toLowerCase()}" ? "bg-blue-600 text-white" : "text-gray-600 hover:bg-gray-100"}\`}\n          >\n            ${p}\n          </button>`).join("\n");

    const pageRoutes = pages.map(p => {
      const name = p.charAt(0).toUpperCase() + p.slice(1).replace(/\s+/g, "");
      return `      {page === "${p.toLowerCase()}" && <${name}Page />}`;
    }).join("\n");

    return `// ${appName} - Full Application\n\n${pageComponents}\n\nfunction App() {\n  const [page, setPage] = React.useState("${pages[0].toLowerCase()}");\n\n  return (\n    <div className="min-h-screen bg-gray-50">\n      <nav className="bg-white shadow-sm border-b px-6 py-3 flex items-center gap-4">\n        <h1 className="text-lg font-bold mr-6">${appName}</h1>\n${navItems}\n      </nav>\n      <main className="max-w-6xl mx-auto">\n${pageRoutes}\n      </main>\n    </div>\n  );\n}\n\nReactDOM.createRoot(document.getElementById('root')).render(<App />);`;
  }
}

export const progressiveAppTypesService = lazyService(() => ProgressiveAppTypesService.getInstance());
export type { AppType, AppTypeConfig, AppTypeDecision };
