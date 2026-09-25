import { createHash, randomUUID } from "node:crypto";
import { storage } from "../storage";

/**
 * These first-party, private-use starters are deliberately browser-local: data
 * lives in this browser's localStorage, not in LocalForge's project database.
 * Each created project gets a distinct key. Clearing site data deletes records.
 * No authentication, cloud sync, or multi-user access is provided.
 */
export const STARTER_VERSION = "1.0.0";
export const STARTER_DEPENDENCIES = {
  react: "18.3.1",
  "react-dom": "18.3.1",
  vite: "7.3.5",
} as const;

export type StarterId = "internal-records" | "project-tracker" | "workflow-dashboard";
export interface StarterDefinition {
  id: StarterId;
  version: string;
  name: string;
  description: string;
  category: string;
  provenance: "localforge-first-party";
  storage: "browser-localStorage";
  compatibility: string;
  dependencies: typeof STARTER_DEPENDENCIES;
  evidence: string;
  screens: string[];
  fields: string[];
  statuses: string[];
  components: string[];
  releaseSha256: string;
}

const sharedComponents = ["StarterNavigation", "StarterForm", "StarterTable", "StarterStatus", "StarterSettings"];
const starterEvidence = "Automated jsdom: server/services/proven-starters.service.test.ts; actual browser add/edit/reload/error and opaque A/B isolation verified; manual assistive-technology testing not performed.";
const definitions: Omit<StarterDefinition, "releaseSha256">[] = [
  {
    id: "internal-records", version: STARTER_VERSION, name: "Internal records",
    description: "Keep and find private records with editable details and status.",
    category: "productivity", provenance: "localforge-first-party", storage: "browser-localStorage",
    compatibility: "React 18, Vite 7, modern browser with localStorage; private single-browser use only",
    dependencies: STARTER_DEPENDENCIES, evidence: starterEvidence,
    screens: ["Records", "Settings"], fields: ["Title", "Details", "Status"],
    statuses: ["Open", "In progress", "Archived"], components: sharedComponents,
  },
  {
    id: "project-tracker", version: STARTER_VERSION, name: "Project tracker",
    description: "Track personal or client work, owners, notes and project status locally.",
    category: "productivity", provenance: "localforge-first-party", storage: "browser-localStorage",
    compatibility: "React 18, Vite 7, modern browser with localStorage; no client login/sharing",
    dependencies: STARTER_DEPENDENCIES, evidence: starterEvidence,
    screens: ["Projects", "Settings"], fields: ["Project", "Client or owner", "Notes", "Status"],
    statuses: ["Planned", "Active", "Completed"], components: sharedComponents,
  },
  {
    id: "workflow-dashboard", version: STARTER_VERSION, name: "Workflow dashboard",
    description: "Manage work items with a live status summary and searchable queue.",
    category: "dashboard", provenance: "localforge-first-party", storage: "browser-localStorage",
    compatibility: "React 18, Vite 7, modern browser with localStorage; private single-browser use only",
    dependencies: STARTER_DEPENDENCIES, evidence: starterEvidence,
    screens: ["Dashboard", "Work queue", "Settings"], fields: ["Work item", "Details", "Status"],
    statuses: ["To do", "Doing", "Done"], components: sharedComponents,
  },
];

export function listProvenStarters(): StarterDefinition[] {
  return definitions.map(d => ({
    ...d, releaseSha256: createHash("sha256").update(JSON.stringify({
      version: d.version, id: d.id, fields: d.fields, statuses: d.statuses, screens: d.screens,
      dependencies: d.dependencies, appSource: APP_SOURCE, style: STYLE,
    })).digest("hex"),
    screens: [...d.screens], fields: [...d.fields], statuses: [...d.statuses], components: [...d.components],
  }));
}

export function getProvenStarter(id: string): StarterDefinition | undefined {
  return listProvenStarters().find(item => item.id === id);
}

// Generated app components contract: Navigation uses real buttons and aria-current;
// Form labels every field and exposes validation errors; Table uses a responsive
// overflow region with headers and labeled actions; Status is role=status/alert;
// Settings edits a persisted display title and explains local storage limits.
// The three variants share the same behavior, with schema and labels provided by
// immutable, pinned metadata. No project/user data is embedded in the package.
const APP_SOURCE = String.raw`
const CONFIG = __CONFIG__;
const STORAGE_KEY = __STORAGE_KEY__;

async function readStore() {
  const raw = window.__LOCALFORGE_PREVIEW_STORE__
    ? await window.__LOCALFORGE_PREVIEW_STORE__.read()
    : window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return { records: [], title: CONFIG.name };
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.records) || typeof parsed.title !== "string"
    || parsed.records.some(item => !item || typeof item.id !== "string" ||
      typeof item.title !== "string" || typeof item.details !== "string" ||
      typeof item.owner !== "string" || !CONFIG.statuses.includes(item.status))) {
    throw new Error("Saved data has an unexpected format. No changes were made.");
  }
  return parsed;
}
async function writeStore(state) {
  if (window.__LOCALFORGE_PREVIEW_STORE__) {
    await window.__LOCALFORGE_PREVIEW_STORE__.write(JSON.stringify(state));
  } else {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}
function StarterNavigation({ active, onSelect, screens }) {
  return <nav aria-label="Sections" className="starter-nav">
    {screens.map(screen => <button key={screen} type="button"
      aria-current={active === screen ? "page" : undefined}
      onClick={() => onSelect(screen)}>{screen}</button>)}
  </nav>;
}
function StarterStatus({ message, error }) {
  if (!message) return null;
  return <p role={error ? "alert" : "status"} className={error ? "starter-error" : "starter-ok"}>{message}</p>;
}
function StarterForm({ entry, onSave, onCancel }) {
  const [title, setTitle] = React.useState(entry ? entry.title : "");
  const [details, setDetails] = React.useState(entry ? entry.details : "");
  const [owner, setOwner] = React.useState(entry ? entry.owner : "");
  const [status, setStatus] = React.useState(entry ? entry.status : CONFIG.statuses[0]);
  const [validation, setValidation] = React.useState("");
  const submit = (event) => {
    event.preventDefault();
    if (!title.trim()) { setValidation(CONFIG.fields[0] + " is required."); return; }
    setValidation("");
    onSave({ id: entry ? entry.id : crypto.randomUUID(), title: title.trim(),
      details: details.trim(), owner: owner.trim(), status });
  };
  return <form onSubmit={submit} className="starter-form">
    <h2>{entry ? "Edit" : "Add"} {CONFIG.singular}</h2>
    <label htmlFor="starter-title">{CONFIG.fields[0]}</label>
    <input id="starter-title" value={title} required onChange={e => setTitle(e.target.value)} />
    {CONFIG.hasOwner && <><label htmlFor="starter-owner">{CONFIG.fields[1]}</label>
      <input id="starter-owner" value={owner} onChange={e => setOwner(e.target.value)} /></>}
    <label htmlFor="starter-details">{CONFIG.hasOwner ? CONFIG.fields[2] : CONFIG.fields[1]}</label>
    <textarea id="starter-details" value={details} onChange={e => setDetails(e.target.value)} />
    <label htmlFor="starter-status">Status</label>
    <select id="starter-status" value={status} onChange={e => setStatus(e.target.value)}>
      {CONFIG.statuses.map(value => <option key={value} value={value}>{value}</option>)}
    </select>
    {validation && <StarterStatus message={validation} error />}
    <div className="starter-actions"><button type="submit">{entry ? "Save changes" : "Add " + CONFIG.singular}</button>
      {entry && <button type="button" onClick={onCancel}>Cancel</button>}</div>
  </form>;
}
function StarterTable({ records, onEdit, onDelete }) {
  if (!records.length) return <p className="starter-empty">Nothing matches yet. Add an item or adjust your filters.</p>;
  return <div className="starter-table-scroll" role="region" aria-label={CONFIG.name + " results"} tabIndex={0}>
    <table><thead><tr><th scope="col">{CONFIG.fields[0]}</th>
      {CONFIG.hasOwner && <th scope="col">{CONFIG.fields[1]}</th>}
      <th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
      <tbody>{records.map(entry => <tr key={entry.id}><th scope="row">{entry.title}</th>
        {CONFIG.hasOwner && <td>{entry.owner || "—"}</td>}
        <td>{entry.status}</td><td className="starter-actions">
          <button type="button" onClick={() => onEdit(entry)} aria-label={"Edit " + entry.title}>Edit</button>
          <button type="button" onClick={event => onDelete(entry, event.currentTarget)} aria-label={"Delete " + entry.title}>Delete</button>
        </td></tr>)}</tbody></table>
  </div>;
}
function StarterSettings({ title, onTitleChange }) {
  const [draft, setDraft] = React.useState(title);
  React.useEffect(() => setDraft(title), [title]);
  return <section><h2>Settings</h2>
    <p>Private browser-local storage, not server-backed. Clearing site data deletes records. Forking or using a saved template starts a separate empty store; your original records remain untouched. Exported copies and other preview origins do not share records; there is no account, cloud sync or sharing.</p>
    <form onSubmit={event => { event.preventDefault(); onTitleChange(draft.trim()); }}>
      <label htmlFor="starter-display-name">Display name</label>
      <input id="starter-display-name" required value={draft} onChange={event => setDraft(event.target.value)} />
      <button type="submit">Save settings</button>
    </form></section>;
}
function App() {
  const [data, setData] = React.useState({ records: [], title: CONFIG.name });
  const [view, setView] = React.useState(CONFIG.screens[0]);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState("all");
  const [editing, setEditing] = React.useState(null);
  const [deleting, setDeleting] = React.useState(null);
  const deleteTriggerRef = React.useRef(null);
  const confirmDeleteRef = React.useRef(null);
  const searchRef = React.useRef(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  React.useEffect(() => { if (deleting) confirmDeleteRef.current?.focus(); }, [deleting]);
  React.useEffect(() => {
    let active = true;
    readStore().then(value => { if (active) setData(value); })
      .catch(err => { if (active) setError("Could not load saved data: " + err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function commit(next, message) {
    try { await writeStore(next); setData(next); setError(""); setNotice(message); return true; }
    catch (err) { setError("Could not save changes: " + err.message); setNotice(""); return false; }
  }
  async function confirmDelete() {
    if (!deleting) return;
    if (await commit({ ...data, records: data.records.filter(item => item.id !== deleting.id) }, "Deleted " + deleting.title)) {
      if (editing && editing.id === deleting.id) setEditing(null);
      setDeleting(null);
      searchRef.current?.focus();
    }
  }
  const visible = data.records.filter(item =>
    (filter === "all" || item.status === filter) &&
    [item.title, item.details, item.owner].some(value => value.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="starter-shell">
    <style>{__STYLE__}</style>
    <header><h1>{data.title}</h1><p>{CONFIG.description}</p></header>
    <StarterNavigation active={view} onSelect={screen => { setView(screen); setDeleting(null); setNotice(""); }} screens={CONFIG.screens} />
    <main>
      {loading ? <p role="status">Loading saved items…</p> : <>
        <StarterStatus error={!!error} message={error || notice} />
        {error.startsWith("Could not load") ? <button type="button" onClick={async () => {
          try { setData(await readStore()); setError(""); } catch (err) { setError("Could not load saved data: " + err.message); }
        }}>Retry loading</button> : <>
          {view === "Settings" ? <StarterSettings title={data.title} onTitleChange={title => commit({ ...data, title }, "Settings saved")} /> : <>
            {CONFIG.dashboard && view === "Dashboard" && <section aria-label="Status summary" className="starter-summary">
              <h2>Work overview</h2>{CONFIG.statuses.map(status => <div key={status}>{status}: {data.records.filter(item => item.status === status).length}</div>)}
            </section>}
            <StarterForm key={editing ? editing.id : "new"} entry={editing}
              onCancel={() => setEditing(null)} onSave={async entry => {
                const next = editing ? data.records.map(item => item.id === entry.id ? entry : item) : [...data.records, entry];
                if (await commit({ ...data, records: next }, editing ? "Changes saved" : "Item added")) setEditing(null);
              }} />
            <section><h2>{CONFIG.singular === "Project" ? "Projects" : "Items"} ({visible.length})</h2>
              <div className="starter-filters"><label htmlFor="starter-search">Search</label>
                <input id="starter-search" ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)} />
                <label htmlFor="starter-filter">Filter by status</label>
                <select id="starter-filter" value={filter} onChange={event => setFilter(event.target.value)}>
                  <option value="all">All</option>{CONFIG.statuses.map(s => <option key={s} value={s}>{s}</option>)}
                </select></div>
              <StarterTable records={visible} onEdit={entry => { setDeleting(null); setEditing(entry); }}
                onDelete={(entry, trigger) => { deleteTriggerRef.current = trigger; setDeleting(entry); setNotice(""); }} />
              {deleting && <div className="starter-confirm" role="group" aria-labelledby="starter-delete-heading" aria-describedby="starter-delete-warning">
                <h3 id="starter-delete-heading">Delete {deleting.title}?</h3>
                <p id="starter-delete-warning">This cannot be undone. The item remains until you confirm.</p>
                <div className="starter-actions">
                  <button type="button" ref={confirmDeleteRef} aria-describedby="starter-delete-heading starter-delete-warning" onClick={confirmDelete}>Confirm delete</button>
                  <button type="button" onClick={() => { setDeleting(null); deleteTriggerRef.current?.focus(); }}>Cancel delete</button>
                </div>
              </div>}
            </section>
          </>}
        </>}
      </>}
    </main>
  </div>;
}
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
`;

const STYLE = `
.starter-shell{font:16px/1.5 system-ui,sans-serif;color:#17243b;background:#f7f8fa;min-height:100vh}
.starter-shell *{box-sizing:border-box}.starter-shell header,.starter-shell main,.starter-nav{max-width:1100px;margin:auto;padding:16px}
.starter-shell h1{font-size:28px;margin:0}.starter-shell h2{font-size:20px}.starter-shell header p{color:#475569}
.starter-nav{display:flex;gap:8px;flex-wrap:wrap}.starter-shell button,.starter-shell input,.starter-shell select,.starter-shell textarea{font:inherit}
.starter-shell button{padding:8px 14px;border-radius:9px;border:1px solid #64748b;background:white;color:#17243b;cursor:pointer}
.starter-shell button:hover{background:#e0e7ff}.starter-shell button:focus-visible,.starter-shell input:focus-visible,.starter-shell select:focus-visible,.starter-shell textarea:focus-visible,.starter-table-scroll:focus-visible{outline:3px solid #4f46e5;outline-offset:2px}
.starter-nav [aria-current=page],.starter-shell button[type=submit]{background:#313c90;color:white}
.starter-shell main{display:grid;gap:20px}.starter-shell section,.starter-form{background:white;border:1px solid #e2e8f0;border-radius:14px;padding:18px;min-width:0}
.starter-form,.starter-shell form{display:grid;gap:8px}.starter-shell input,.starter-shell textarea,.starter-shell select{padding:9px;border:1px solid #94a3b8;border-radius:8px;min-width:0;width:100%}
.starter-actions,.starter-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.starter-filters{margin-bottom:12px}.starter-filters input,.starter-filters select{width:auto;max-width:100%;flex:1 1 160px}
.starter-table-scroll{max-width:100%;overflow:auto}.starter-shell table{border-collapse:collapse;width:100%;min-width:450px;text-align:left}
.starter-shell th,.starter-shell td{padding:12px;border-bottom:1px solid #e2e8f0}.starter-shell .starter-empty{padding:24px;background:#f8fafc}
.starter-ok{padding:12px;background:#ecfdf5}.starter-error{padding:12px;background:#fef2f2;color:#991b1b}
.starter-summary{display:flex;gap:16px;flex-wrap:wrap}.starter-summary h2{width:100%}
.starter-confirm{padding:16px;border:2px solid #b45309;border-radius:10px;background:#fffbeb}.starter-confirm h3{margin:0}.starter-confirm p{margin:6px 0 12px}
@media(max-width:640px){.starter-shell header,.starter-shell main,.starter-nav{padding:12px}.starter-shell h1{font-size:24px}}
`;

export function assembleProvenStarter(id: string, instanceId: string): { metadata: StarterDefinition; files: { path: string; content: string }[]; code: string } {
  const metadata = getProvenStarter(id);
  if (!metadata) throw new Error(`Unknown starter: ${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(instanceId)) throw new Error("A project UUID is required for isolated storage");
  const config = {
    name: metadata.name, description: metadata.description, fields: metadata.fields,
    statuses: metadata.statuses, screens: metadata.screens,
    singular: id === "project-tracker" ? "Project" : id === "internal-records" ? "Record" : "Work item",
    dashboard: id === "workflow-dashboard", hasOwner: id === "project-tracker",
  };
  const code = APP_SOURCE.replace("__CONFIG__", JSON.stringify(config))
    .replace("__STORAGE_KEY__", JSON.stringify(`localforge-starter:${instanceId}`))
    .replace("__STYLE__", JSON.stringify(STYLE));
  const manifest = {
    schemaVersion: 1, starterId: id, starterVersion: metadata.version,
    provenance: metadata.provenance, storage: metadata.storage, compatibility: metadata.compatibility,
    dependencies: metadata.dependencies, evidence: metadata.evidence,
    releaseSha256: metadata.releaseSha256,
    sourceSha256: createHash("sha256").update(code).digest("hex"),
    copyData: "Forking or using a saved template starts an independent empty browser-local store; original records are not copied.",
    // This is a source identity, not evidence that this instance passed tests.
  };
  return { metadata, code, files: [
    { path: "src/App.jsx", content: code },
    { path: "src/main.jsx", content: `import React from "react";\nimport ReactDOM from "react-dom/client";\nwindow.React = React;\nwindow.ReactDOM = ReactDOM;\nimport("./App.jsx");\n` },
    { path: "index.html", content: '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Private starter</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>' },
    { path: "package.json", content: JSON.stringify({ name: `localforge-${id}`, version: metadata.version, private: true, type: "module", scripts: { dev: "vite --host 127.0.0.1", build: "vite build" }, dependencies: { react: STARTER_DEPENDENCIES.react, "react-dom": STARTER_DEPENDENCIES["react-dom"] }, devDependencies: { vite: STARTER_DEPENDENCIES.vite } }, null, 2) },
    { path: "localforge-starter.json", content: JSON.stringify(manifest, null, 2) },
  ] };
}

export async function createProjectFromProvenStarter(id: string, name: string) {
  const instanceId = randomUUID();
  const assembled = assembleProvenStarter(id, instanceId);
  // The key is allocated independently of LocalForge's project id so a fork or
  // exported copy can intentionally carry its browser-local data namespace.
  const project = await storage.createProject({
    name, description: assembled.metadata.description, messages: [],
  });
  try {
    const updated = await storage.updateProject(project.id, {
      generatedCode: assembled.code, generatedFiles: assembled.files,
      lastPrompt: `Started from ${assembled.metadata.name} ${assembled.metadata.version}`,
    });
    if (!updated) throw new Error("Could not save assembled starter project");
    return updated;
  } catch (error) {
    await storage.deleteProject(project.id);
    throw error;
  }
}