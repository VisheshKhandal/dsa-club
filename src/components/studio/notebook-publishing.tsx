"use client";
import { useEffect, useState } from "react";
import type { NotebookMapping } from "@/features/notebooks/types";
type Version = { resourceKey: string; version: string; status: string; failures: string[]; unresolvedLinks: string[]; mapping: NotebookMapping };
type Resource = { key: string; activeVersion: string | null; previousVersion: string | null };
export function NotebookPublishing() {
  const [data, setData] = useState<{ versions: Version[]; resources: Resource[]; mode?: "local" } | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  async function load() {
    try { const r = await fetch("/api/studio/notebooks", { cache: "no-store" }); if (!r.ok) throw new Error("Cannot load notebook versions."); setData(await r.json()); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Load failed."); }
  }
  useEffect(() => { void load(); }, []);
  async function act(action: string, id: string, version: string) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/studio/notebooks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, id, version }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error); setMessage(action + " completed."); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Operation failed."); } finally { setBusy(false); }
  }
  return <div className="space-y-5"><h1 className="text-2xl font-semibold">Full PDF notebooks</h1><p>Topic associations and study guides live in content/notebooks/mappings.json. Prepare and validate original PDFs with the CLI, then activate a complete version. There are no extracted page-image assets.</p>
    {data?.mode === "local" && <p role="status">This localhost app uses the private full-PDF catalog. Use local-publish, local-rollback or local-retire in the CLI to change it.</p>}
    {message && <p role="status">{message} <button className="underline" onClick={load}>Reload</button></p>}
    {!data && <p>Loading original PDF versions…</p>}{data?.versions.length === 0 && <p>No full-PDF imports yet. Run prepare and import.</p>}
    {data?.versions.map(v => { const r = data.resources.find(r => r.key === v.resourceKey); return <section key={v.resourceKey + "/" + v.version} className="space-y-3 rounded-xl border border-white/15 p-5">
      <h2 className="text-lg font-semibold">{v.mapping.title}</h2><p className="text-sm">{v.mapping.pageCount} complete pages · {v.mapping.language} · {v.mapping.author}</p><p className="break-all font-mono text-xs">{v.version}</p><p>{v.status} {r?.activeVersion === v.version ? "· ACTIVE" : ""}</p>
      <details><summary className="cursor-pointer">Review document associations and chapter guides</summary><pre className="max-h-96 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(v.mapping, null, 2)}</pre></details>
      <details><summary className="cursor-pointer">Validation failures ({v.failures.length})</summary><ul>{v.failures.map(f => <li key={f}>{f}</li>)}</ul></details>
      <details><summary className="cursor-pointer">Unmatched external problems ({v.unresolvedLinks.length})</summary><ul className="max-h-60 overflow-auto text-xs">{v.unresolvedLinks.map(u => <li key={u}>{u}</li>)}</ul></details>
      {data.mode !== "local" && <div className="flex flex-wrap gap-3">{["retry", ...(v.status === "ready" && r?.activeVersion !== v.version ? ["publish"] : []), ...(r?.activeVersion === v.version ? ["retire"] : []), ...(r?.previousVersion ? ["rollback"] : [])].map(action => <button key={action} disabled={busy} className="rounded border border-violet-300/30 px-3 py-2 text-sm disabled:opacity-40" onClick={() => act(action, v.resourceKey, v.version)}>{action === "retry" ? "Retry validation" : action}</button>)}</div>}
    </section>; })}
  </div>;
}
