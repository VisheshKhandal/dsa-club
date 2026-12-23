"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BookOpen, FileText, ArrowUpRight, RotateCw } from "lucide-react";
import type { NotebookSummary } from "@/features/notebooks/types";
import { readerJson } from "./notebook-reader-state";
const PdfWorkspace = dynamic(() => import("./pdf-workspace"), { ssr: false, loading: () => <p role="status" className="rounded-xl border p-5">Opening PDF reader…</p> });
export function FieldNotesEntry({ type, slug, missionId, stageKey, list = false, initialId }: {
  type?: "topic" | "pattern" | "mission" | "problem"; slug?: string; missionId?: string; stageKey?: string | null; list?: boolean; initialId?: string;
}) {
  const [notebooks, setNotebooks] = useState<NotebookSummary[]>([]), [status, setStatus] = useState("loading"), [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string | null>(initialId ?? null), [closing, setClosing] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null), owned = useRef(false);
  useEffect(() => {
    if (initialId) { setStatus("ready"); return; }
    const controller = new AbortController(); setStatus("loading"); setNotebooks([]); setSelected(null);
    const params = new URLSearchParams({ type: type || "topic", slug: slug || "" });
    if (missionId) params.set("missionId", missionId); if (stageKey) params.set("stageKey", stageKey);
    readerJson<{ notebooks: NotebookSummary[] }>("/api/notebooks?" + params, { signal: controller.signal })
      .then(data => { setNotebooks(data.notebooks); setStatus("ready"); })
      .catch(e => { if (!controller.signal.aborted) setStatus(e.message); });
    return () => controller.abort();
  }, [type, slug, missionId, stageKey, initialId, retry]);
  useEffect(() => {
    const sync = () => {
      const id = new URL(window.location.href).searchParams.get("notes");
      setClosing(false); setSelected(id && /^[a-f0-9]{24}$/.test(id) ? id : initialId ?? null);
      if (!id && !initialId) { owned.current = false; requestAnimationFrame(() => trigger.current?.focus()); }
    };
    if (!initialId) sync(); window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [notebooks, initialId]);
  const open = (n: NotebookSummary, element: HTMLButtonElement) => {
    trigger.current = element; const url = new URL(window.location.href); url.searchParams.set("notes", n.id);
    if (n.startPage > 1) url.searchParams.set("notesPage", String(n.startPage)); else url.searchParams.delete("notesPage");
    window.history.pushState({ ...window.history.state, notebook: true }, "", url); owned.current = true; setSelected(n.id);
  };
  const close = () => {
    if (initialId) { if (window.history.length > 1) window.history.back(); else window.location.assign("/learn"); return; }
    setSelected(null);
    if (owned.current) { setClosing(true); owned.current = false; window.history.back(); }
    else { const url = new URL(window.location.href); for (const key of ["notes", "notesPage", "notesView"]) url.searchParams.delete(key); window.history.replaceState(window.history.state, "", url); }
    requestAnimationFrame(() => trigger.current?.focus());
  };
  if (!initialId && !list && status === "ready" && !notebooks.length) return null;
  const primary = notebooks.filter(n => n.role === "primary"), supporting = notebooks.filter(n => n.role !== "primary");
  const card = (n: NotebookSummary) => <li key={n.id} className={"group rounded-2xl border p-5 " + (n.role === "primary" ? "border-(--color-purple)/40 bg-(--color-purple)/5" : "border-(--color-border) bg-(--color-surface-2)")}>
    <div className="flex items-start gap-4"><span className="rounded-xl bg-(--color-purple)/10 p-3 text-(--color-purple)"><FileText size={24} /></span><div className="min-w-0 flex-1">
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-(--color-text-muted)">{n.role === "primary" ? "Topic notebook" : n.role === "shared" ? "Shared reference PDF" : "Supporting PDF"}</p>
      <h3 className="text-lg font-semibold">{n.title}</h3><p className="mt-1 text-sm text-(--color-text-secondary)">Complete PDF · {n.pages} pages · {n.language}</p>
    </div></div>
    <p className="my-4 text-sm leading-relaxed text-(--color-text-secondary)">{n.reason || n.description}</p>
    <div className="flex items-center justify-between gap-3"><span className="text-xs text-(--color-text-muted)">{n.author}</span><button disabled={closing} onClick={e => open(n, e.currentTarget)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-(--color-purple) px-4 text-sm font-semibold text-white disabled:opacity-50" aria-label={"Open " + n.title + " PDF"}>Read PDF <ArrowUpRight size={16} /></button></div>
  </li>;
  return <section aria-label="Field Notes" className={list ? "space-y-6" : "my-3"}>
    {list && <div><p className="text-xs font-semibold uppercase tracking-widest text-(--color-purple)">Your notebook desk</p><h2 className="mt-2 text-2xl font-semibold">Field Notes</h2><p className="mt-2 text-sm leading-relaxed text-(--color-text-secondary)">Full original PDFs for this topic, with a focused reader and DSA Club study tools. Open a notebook and move freely through every page.</p></div>}
    {status === "loading" && list && <p role="status" className="rounded-xl border border-(--color-border) p-5">Finding your topic notebooks…</p>}
    {!["loading", "ready"].includes(status) && <p role="alert">{status} <button className="ml-2 inline-flex items-center gap-2 underline" onClick={() => setRetry(n => n + 1)}><RotateCw size={14} />Retry</button></p>}
    {list && status === "ready" && !notebooks.length && <div className="rounded-xl border border-(--color-border) p-5"><p>No PDF is attached to this task yet.</p><button className="mt-3 underline" onClick={() => setRetry(n => n + 1)}>Check again</button></div>}
    {list ? <>{primary.length > 0 && <ul className="grid gap-4">{primary.map(card)}</ul>}{supporting.length > 0 && <div className="space-y-3"><h3 className="text-sm font-medium text-(--color-text-secondary)">{primary.length ? "More relevant notebooks" : "Available source notebooks"}</h3><ul className="grid gap-4 md:grid-cols-2">{supporting.map(card)}</ul></div>}</> : !initialId && notebooks.length > 0 && <button disabled={closing} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-(--color-border) px-4 text-sm hover:bg-(--color-surface-2)" onClick={e => open(notebooks[0], e.currentTarget)}><BookOpen size={17} />Field Notes<span className="hidden text-(--color-text-muted) sm:inline">· {notebooks[0].title} · full PDF</span></button>}
    {selected && <PdfWorkspace key={selected} id={selected} sources={notebooks} onClose={close} onSwitch={id => {
      const url = new URL(window.location.href); url.searchParams.set("notes", id); url.searchParams.delete("notesPage");
      window.history.replaceState(window.history.state, "", url); setSelected(id);
    }} />}
  </section>;
}
