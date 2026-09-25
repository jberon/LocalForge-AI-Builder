import { useEffect, useState } from "react";
import type { Plan } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";

type Run = NonNullable<Plan["scopedBuild"]>;
const starterOptions = [
  ["", "Keep existing project files"],
  ["internal-records", "Internal records"],
  ["project-tracker", "Project tracker"],
  ["workflow-dashboard", "Workflow dashboard"],
];

/** Candidate staging, explicit evidence, and guarded promotion. */
export function ScopedBuildPanel({ projectId, plan }: { projectId: string; plan: Plan }) {
  const [run, setRun] = useState<Run | null>(plan.scopedBuild ?? null);
  const [starterId, setStarterId] = useState("");
  const [starterEntryPath, setStarterEntryPath] = useState("");
  const [endpoint, setEndpoint] = useState("http://127.0.0.1:1234/v1");
  const [model, setModel] = useState("");
  const [budget, setBudget] = useState(8192);
  const [mapping, setMapping] = useState<Record<string, { file: string; criteria: string[] }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const response = await fetch(`/api/projects/${projectId}/scoped-build`);
        if (!response.ok) throw new Error(`Cannot load build status (${response.status})`);
        const data = await response.json();
        if (!cancelled) setRun(data.run);
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : "Build status unavailable"); }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [projectId, plan.id]);
  async function act(path: string, payload?: object) {
    setBusy(true); setError("");
    try {
      const response = await apiRequest("POST", `/api/projects/${projectId}/scoped-build${path}`, payload ?? {});
      setRun(await response.json());
    } catch (e) { setError(e instanceof Error ? e.message : "Build failed"); }
    finally { setBusy(false); }
  }
  async function verifyAction(path: string, payload?: object) {
    setBusy(true); setError("");
    try {
      await apiRequest("POST", `/api/projects/${projectId}/scoped-build${path}`, payload ?? {});
      const response = await fetch(`/api/projects/${projectId}/scoped-build`);
      if (!response.ok) throw new Error(`Cannot load candidate (${response.status})`);
      setRun((await response.json()).run);
    } catch (e) { setError(e instanceof Error ? e.message : "Verification failed"); }
    finally { setBusy(false); }
  }
  const canStart = !run || ["cancelled", "failed", "awaiting_verification"].includes(run.status);
  return (
    <section className="rounded-xl border p-4 space-y-3" aria-label="Reliable local build" data-testid="scoped-build">
      <h3 className="font-semibold">Build in small local steps</h3>
      <p className="text-sm text-muted-foreground">Opt-in: stage changes against the approved brief. Your working app will not change until a separate verification and promotion step. Local models only.</p>
      {canStart && plan.status === "approved" && (
        <div className="grid gap-2">
          <p className="text-sm">Choose the exact file and acceptance checks for each step. Unmapped work is rejected rather than guessed.</p>
          {plan.steps.map(step => {
            const selected = mapping[step.id] ?? { file: plan.filePlan?.length === 1 ? plan.filePlan[0].path : "", criteria: plan.brief?.criteria.length === 1 ? [plan.brief.criteria[0].id] : [] };
            return <div className="rounded-lg border p-3 space-y-2" key={step.id}>
              <p className="text-sm font-medium">{step.title} — {step.description}</p>
              <label className="text-sm">File
                <select className="block w-full rounded-lg border bg-background p-2" value={selected.file}
                  onChange={e => setMapping(prev => ({ ...prev, [step.id]: { ...selected, file: e.target.value } }))}>
                  <option value="">Select exact file</option>
                  {(plan.filePlan?.length ? plan.filePlan.map(f => f.path) : ["src/App.jsx"]).map(path => <option key={path} value={path}>{path}</option>)}
                </select>
              </label>
              <fieldset><legend className="text-sm">Acceptance checks</legend>
                {plan.brief?.criteria.map(c => <label key={c.id} className="flex items-start gap-2 text-sm py-1">
                  <input type="checkbox" checked={selected.criteria.includes(c.id)} onChange={e => setMapping(prev => ({
                    ...prev, [step.id]: { ...selected, criteria: e.target.checked ? [...selected.criteria, c.id] : selected.criteria.filter(id => id !== c.id) },
                  }))} /> {c.id}: {c.outcome}
                </label>)}
              </fieldset>
            </div>;
          })}
          <label className="text-sm">Foundation
            <select className="block w-full rounded-lg border bg-background p-2" value={starterId} onChange={e => setStarterId(e.target.value)}>
              {starterOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {starterId && <label className="text-sm">Approved path for starter app entry
            <select className="block w-full rounded-lg border bg-background p-2"
              value={starterEntryPath || (plan.filePlan?.some(f => f.path === "src/App.jsx") ? "src/App.jsx" : "")}
              onChange={e => setStarterEntryPath(e.target.value)}>
              <option value="">Select approved app entry path</option>
              {plan.filePlan?.filter(f => /\.[cm]?[jt]sx?$/.test(f.path)).map(f => <option key={f.path} value={f.path}>{f.path}</option>)}
            </select>
            <span className="block text-xs text-muted-foreground">The tested starter app is staged at this exact approved path. Its entry import is assembled deterministically; existing working files remain unchanged.</span>
          </label>}
          <label className="text-sm">Local endpoint
            <input className="block w-full rounded-lg border bg-background p-2" value={endpoint} onChange={e => setEndpoint(e.target.value)} />
          </label>
          <label className="text-sm">Loaded builder model
            <input className="block w-full rounded-lg border bg-background p-2" value={model} onChange={e => setModel(e.target.value)} />
          </label>
          <label className="text-sm">Context tokens
            <input type="number" min="2048" max="32768" className="block w-full rounded-lg border bg-background p-2" value={budget} onChange={e => setBudget(Number(e.target.value))} />
          </label>
          <Button disabled={busy || !model.trim()} onClick={() => void act("", {
            starterId: starterId || undefined,
            starterEntryPath: starterId ? (starterEntryPath || (plan.filePlan?.some(f => f.path === "src/App.jsx") ? "src/App.jsx" : undefined)) : undefined,
            endpoint, model, maxContextTokens: budget,
            mappings: plan.steps.map(step => ({
              stepId: step.id,
              file: mapping[step.id]?.file ?? (plan.filePlan?.length === 1 ? plan.filePlan[0].path : "src/App.jsx"),
              criteria: mapping[step.id]?.criteria ?? (plan.brief?.criteria.length === 1 ? [plan.brief.criteria[0].id] : []),
            })),
          })}>Begin scoped build</Button>
        </div>
      )}
      {run && (
        <div aria-live="polite" className="space-y-2 text-sm">
          <p>Run {run.id.slice(0, 8)} · {run.status.replaceAll("_", " ")} · approved brief revision {run.briefVersion}</p>
          {run.starter && <p>Starter: {run.starter.id} v{run.starter.version}</p>}
          <ol className="list-decimal pl-5 space-y-1">
            {run.steps.map(s => <li key={s.id}>{s.title} — {s.status}; {s.allowedFiles.join(", ")}; criteria {s.requirementIds.join(", ") || "none"}; context {s.contextTokens || "pending"} tokens{s.error ? ` · ${s.error}` : ""}</li>)}
          </ol>
          {run.error && <p role="alert" className="text-destructive">{run.error}</p>}
          {["ready", "paused"].includes(run.status) && <Button disabled={busy} onClick={() => void act(`/${run.id}/step`)}>{run.steps.some(s => s.status === "completed") ? "Resume next step" : "Run first step"}</Button>}
          {run.status === "failed" && <Button disabled={busy} onClick={() => void act(`/${run.id}/retry`)}>Retry failed step</Button>}
          {["ready", "running", "paused"].includes(run.status) && <Button variant="outline" onClick={() => void act(`/${run.id}/cancel`)}>Cancel staged build</Button>}
           {run.status === "awaiting_verification" && <>
             <p>Candidate staged separately from working files. Verification is bound to this candidate revision, approved brief and working base.</p>
             {!run.verification?.promotedVersionId && <Button disabled={busy || run.verification?.status === "running"} onClick={() => void verifyAction(`/${run.id}/verify`)}>Verify candidate</Button>}
             {(busy || run.verification?.status === "running") && <Button variant="outline"
               onClick={() => void apiRequest("POST", `/api/projects/${projectId}/scoped-build/${run.id}/verify/cancel`, {})
                 .catch(e => setError(e instanceof Error ? e.message : "Cancellation failed"))}>Cancel verification/repair</Button>}
             {run.verification && <div className="space-y-2 rounded-lg border p-3">
               <p className="font-medium">Verification: {run.verification.status} · candidate {run.verification.candidateDigest.slice(0, 12)}{run.verification.status === "running" ? " · checks in progress (not passing evidence)" : ""}</p>
               <ul className="space-y-1">{run.verification.checks.map(c =>
                 <li key={c.id}>{c.id}: <strong>{c.status}</strong> — {c.message}</li>)}</ul>
               {run.verification.status === "failed" && !run.verification.promotedVersionId && <div className="space-y-2">
                 <p>Repair is limited to two attempts per step; each patch requires a fresh verification.</p>
                 {run.steps.map(s => <Button key={s.id} variant="outline" disabled={busy || (run.repairAttempts?.[s.id] ?? 0) >= 2}
                   onClick={() => void verifyAction(`/${run.id}/repair`, { stepId: s.id })}>
                   Repair {s.title} ({run.repairAttempts?.[s.id] ?? 0}/2)
                 </Button>)}
               </div>}
               {run.verification.status === "passed" && !run.verification.promotedVersionId &&
                 <Button disabled={busy} onClick={() => void verifyAction(`/${run.id}/promote`, { candidateDigest: run.verification!.candidateDigest })}>
                   Promote exactly verified candidate
                 </Button>}
               {run.verification.promotedVersionId && <div className="space-y-2">
                 <p>Promoted version {run.verification.promotedVersionId}. Recovery checkpoint {run.verification.preVersionId}.</p>
                 <Button variant="outline" disabled={busy || !run.verification.promotedWorkingDigest}
                   onClick={() => void verifyAction(`/${run.id}/recover`, { expectedWorkingDigest: run.verification!.promotedWorkingDigest })}>
                   Restore pre-promotion version if working files are unchanged
                 </Button>
               </div>}
             </div>}
           </>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}