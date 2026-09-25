import { db } from "../server/db";
import { DatabaseStorage } from "../server/storage";

if (process.env.QUALITY_DB_ISOLATED !== "1" ||
    !process.env.DATABASE_URL?.includes("?host=/tmp/quality-db.") ||
    process.env.QUALITY_BROWSER_FIXTURE !== "1") {
  throw new Error("Refusing to seed without a private disposable PostgreSQL socket");
}

const storage = new DatabaseStorage();
const baselineFiles = [
  {
    path: "src/App.tsx",
    content: 'import { Badge } from "./components/Badge";\nexport default function App() { return <main><h1>Fixture: Before restore</h1><Badge /></main>; }\n',
  },
  { path: "src/components/Badge.tsx", content: "export function Badge() { return <span>Saved baseline</span>; }\n" },
];
const currentFiles = [
  {
    path: "src/App.tsx",
    content: 'import { Badge } from "./components/Badge";\nexport default function App() { return <main><h1>Fixture: Current working copy</h1><Badge /></main>; }\n',
  },
  { path: "src/components/Badge.tsx", content: "export function Badge() { return <span>Unsaved changes</span>; }\n" },
];
const otherFiles = [
  { path: "src/App.tsx", content: "export default function App() { return <main><h1>Fixture: Independent project</h1></main>; }\n" },
];

try {
  const first = await storage.createProject({
    name: "Browser QA — restore this project",
    description: "Disposable local two-file restore/reload/export fixture.",
    messages: [],
    generatedFiles: baselineFiles,
    generatedCode: baselineFiles[0].content,
  });
  const other = await storage.createProject({
    name: "Browser QA — isolated second project",
    description: "Disposable cross-project isolation fixture.",
    messages: [],
    generatedFiles: otherFiles,
    generatedCode: otherFiles[0].content,
  });
  await storage.createVersion(first.id, "Seed: saved baseline");
  await storage.createVersion(other.id, "Seed: independent baseline");
  await storage.updateProject(first.id, {
    generatedFiles: currentFiles,
    generatedCode: currentFiles[0].content,
  });
  console.log(`Fixture project: ${first.id}`);
  console.log(`Isolation project: ${other.id}`);
} finally {
  await db!.$client.end();
}