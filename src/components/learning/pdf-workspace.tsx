"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bookmark, BookmarkPlus, Check, ChevronLeft, ChevronRight, Expand, FileText, List, LoaderCircle, Minimize, PanelRightClose, PanelRightOpen, RotateCw, Search, Sun, X, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import type * as PdfEngine from "pdfjs-dist";
import "pdfjs-dist/web/pdf_viewer.css";
import type { NotebookSummary, ReaderData } from "@/features/notebooks/types";
import { normalizeProblemUrl } from "@/features/notebooks/types";
import { PDF_ENGINE_VERSION } from "@/features/notebooks/pdf-engine-version";
import { PdfPage, destinationPage, type PdfLink } from "./pdf-page";
import { readerJson, saveReadingState, waitForReadingState, type ReadingUpdate } from "./notebook-reader-state";

const tool = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-3 text-sm transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-violet-400 disabled:opacity-35 motion-reduce:transition-none";
type OutlineItem = { title: string; page: number; depth: number };
type SearchHit = { page: number; text: string };
export default function PdfWorkspace({ id, sources, onClose, onSwitch }: { id: string; sources: NotebookSummary[]; onClose: () => void; onSwitch: (id: string) => void }) {
  const router = useRouter(), dialog = useRef<HTMLDialogElement>(null), viewport = useRef<HTMLDivElement>(null), returnButton = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<ReaderData | null>(null), [pdf, setPdf] = useState<PDFDocumentProxy | null>(null), [engine, setEngine] = useState<typeof PdfEngine | null>(null);
  const [error, setError] = useState(""), [retry, setRetry] = useState(0), [loading, setLoading] = useState(0), [saveError, setSaveError] = useState("");
  const [page, setPage] = useState(1), [draftPage, setDraftPage] = useState("1"), [zoom, setZoom] = useState(1), [rotation, setRotation] = useState(0);
  const [fit, setFit] = useState<"width" | "page">("width"), [paper, setPaper] = useState({ width: 595, height: 842 }), [fitWidth, setFitWidth] = useState(700);
  const [expanded, setExpanded] = useState(true), [narrow, setNarrow] = useState(false), [desk, setDesk] = useState(false), [tab, setTab] = useState<"context" | "contents" | "find" | "practice">("context");
  const [brightness, setBrightness] = useState(1), [settings, setSettings] = useState(false), [bookmarked, setBookmarked] = useState(false), [savedPages, setSavedPages] = useState<number[]>([]);
  const [outline, setOutline] = useState<OutlineItem[]>([]), [query, setQuery] = useState(""), [hits, setHits] = useState<SearchHit[]>([]), [searchProgress, setSearchProgress] = useState(0), [searching, setSearching] = useState(false);
  const [pageLinks, setPageLinks] = useState<Record<number, PdfLink[]>>({}), [showAllProblems, setShowAllProblems] = useState(false), [practiceBusy, setPracticeBusy] = useState("");
  const latest = useRef<ReadingUpdate | null>(null), currentPage = useRef(1), closing = useRef(false), frame = useRef(0), textCache = useRef(new Map<number, string>());
  const width = Math.max(220, (fit === "page" && viewport.current ? Math.min(fitWidth, Math.max(180, viewport.current.clientHeight - 90) * (rotation % 180 ? paper.height / paper.width : paper.width / paper.height)) : fitWidth) * zoom);
  if (data && pdf) latest.current = { page, brightness, savedPages };
  currentPage.current = page;
  const persist = useCallback((input: ReadingUpdate) => { void saveReadingState(id, input).then(() => setSaveError(""), () => setSaveError("Reading position could not be saved. Retry saving.")); }, [id]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null; returnButton.current?.focus();
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => { setNarrow(media.matches); setDesk(!media.matches); };
    sync(); media.addEventListener("change", sync);
    return () => { media.removeEventListener("change", sync); previous?.focus(); };
  }, []);
  useEffect(() => {
    const element = dialog.current; if (!element) return;
    element.close(); if (expanded || narrow) element.showModal(); else element.show();
  }, [expanded, narrow]);
  const goTo = useCallback((number: number) => {
    if (!pdf) return;
    const next = Math.min(pdf.numPages, Math.max(1, number)), root = viewport.current;
    currentPage.current = next; setPage(next); setDraftPage(String(next));
    const target = root?.querySelector<HTMLElement>('[data-pdf-page="' + next + '"]');
    if (root && target) root.scrollTo({ top: root.scrollTop + target.getBoundingClientRect().top - root.getBoundingClientRect().top - 12, behavior: "instant" });
    const url = new URL(window.location.href); url.searchParams.set("notesPage", String(next)); window.history.replaceState(window.history.state, "", url);
  }, [pdf]);
  useEffect(() => {
    const controller = new AbortController(); let task: PDFDocumentLoadingTask | undefined; let loaded: PDFDocumentProxy | undefined;
    const documentTextCache = textCache.current;
    setError(""); setLoading(0);
    void (async () => {
      await waitForReadingState(id);
      const [info, library] = await Promise.all([readerJson<ReaderData>("/api/notebooks/" + id, { signal: controller.signal }), import("pdfjs-dist/legacy/build/pdf.mjs")]);
      if (controller.signal.aborted) return;
      setData(info); library.GlobalWorkerOptions.workerSrc = "/pdf-engine/" + PDF_ENGINE_VERSION + "/pdf.worker.min.mjs";
      const base = "/pdf-engine/" + PDF_ENGINE_VERSION + "/";
      task = library.getDocument({ url: info.pdfUrl, withCredentials: true, enableXfa: false, disableAutoFetch: true, disableStream: true,
        rangeChunkSize: 262144, cMapUrl: base + "cmaps/", cMapPacked: true, standardFontDataUrl: base + "standard_fonts/", wasmUrl: base + "wasm/", maxImageSize: 40000000 });
      task.onProgress = (progress: { loaded: number; total: number }) => { if (!controller.signal.aborted) setLoading(progress.total ? Math.round(progress.loaded / progress.total * 100) : 0); };
      loaded = await task.promise; if (controller.signal.aborted) return;
      if (loaded.numPages !== info.pages) throw new Error("The PDF edition has changed. Please reload the notebook.");
      const first = await loaded.getPage(1), size = first.getViewport({ scale: 1 });
      const requested = Number(new URL(window.location.href).searchParams.get("notesPage"));
      const start = requested >= 1 && requested <= info.pages ? requested : info.position.page;
      setPaper({ width: size.width, height: size.height }); setEngine(library); setPdf(loaded); setPage(start); setDraftPage(String(start)); currentPage.current = start;
      setBrightness(info.position.brightness); setBookmarked(info.position.bookmarked); setSavedPages(info.position.savedPages);
      const native: OutlineItem[] = [];
      const walk = async (items: Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>, depth = 0): Promise<void> => {
        for (const item of items ?? []) { if (native.length >= 1000) break; const target = await destinationPage(loaded!, item.dest); if (target) native.push({ title: item.title, page: target, depth }); if (item.items?.length && depth < 5) await walk(item.items, depth + 1); }
      };
      await walk(await loaded.getOutline()); if (!controller.signal.aborted) setOutline(native);
    })().catch(e => { if (!controller.signal.aborted) setError(e.message || "The PDF could not be opened."); });
    return () => { controller.abort(); if (!closing.current && latest.current) persist(latest.current); void task?.destroy().catch(() => {}); documentTextCache.clear(); };
  }, [id, retry, persist]);
  useEffect(() => {
    if (!pdf || !viewport.current) return;
    const root = viewport.current;
    const measure = () => setFitWidth(Math.min(1100, Math.max(220, root.clientWidth - (narrow ? 24 : 64))));
    measure(); const observer = new ResizeObserver(measure); observer.observe(root); return () => observer.disconnect();
  }, [pdf, narrow]);
  useEffect(() => { if (pdf) { const target = currentPage.current; requestAnimationFrame(() => goTo(target)); } }, [pdf, width, rotation, goTo]);
  useEffect(() => { setDraftPage(String(page)); }, [page]);
  useEffect(() => {
    if (!pdf || !data) return; const timer = setTimeout(() => persist({ page, brightness, savedPages }), 650); return () => clearTimeout(timer);
  }, [page, brightness, savedPages, pdf, data, persist]);
  useEffect(() => {
    if (!pdf || query.trim().length < 2) { setHits([]); setSearching(false); return; }
    let cancelled = false;
    const timer = setTimeout(() => { void (async () => {
      setSearching(true); setHits([]); const found: SearchHit[] = [], needle = query.trim().toLowerCase();
      try { for (let n = 1; n <= pdf.numPages; n++) {
        if (cancelled) return; let text = textCache.current.get(n);
        if (text === undefined) { const content = await (await pdf.getPage(n)).getTextContent(); text = content.items.map(item => "str" in item ? item.str : "").join(" "); textCache.current.set(n, text); }
        const index = text.toLowerCase().indexOf(needle); if (index >= 0) found.push({ page: n, text: text.slice(Math.max(0, index - 45), index + needle.length + 100) });
        if (!cancelled && (n % 4 === 0 || n === pdf.numPages || index >= 0)) { setSearchProgress(n); setHits([...found]); }
        if (n % 6 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      } } catch { if (!cancelled) setError("Document search was interrupted. Retry your search."); }
      finally { if (!cancelled) setSearching(false); }
    })(); }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pdf, query]);
  const receiveLinks = useCallback((number: number, links: PdfLink[]) => setPageLinks(previous => ({ ...previous, [number]: links })), []);
  const close = () => { if (closing.current) return; closing.current = true; if (latest.current) persist(latest.current); onClose(); };
  const togglePage = () => { const next = savedPages.includes(page) ? savedPages.filter(n => n !== page) : [...savedPages, page].sort((a, b) => a - b); setSavedPages(next); persist({ page, brightness, savedPages: next }); };
  const openDesk = (next: typeof tab) => { setTab(next); setDesk(true); };
  const chapter = data?.chapters.find(c => page >= c.page && page <= c.endPage);
  const currentUrls = new Set((pageLinks[page] ?? []).flatMap(link => link.url ? [normalizeProblemUrl(link.url)] : []));
  const currentProblems = data?.problems.filter(p => currentUrls.has(normalizeProblemUrl(p.url))) ?? [];
  const problems = currentProblems.length && !showAllProblems ? currentProblems : showAllProblems ? data?.problems ?? [] : data?.problems.filter(p => p.href).slice(0, 8) ?? [];
  const practice = async (url: string) => {
    setPracticeBusy(url); try { const result = await readerJson<{ href: string }>("/api/notebooks/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "practice", url }) }); router.push(result.href); }
    catch (e) { setSaveError(e instanceof Error ? e.message : "Practice could not be opened."); } finally { setPracticeBusy(""); }
  };
  return <dialog ref={dialog} aria-label="DSA Club PDF reader" aria-modal={expanded || narrow ? true : undefined} onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); close(); return; } if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (["ArrowRight", "PageDown"].includes(e.key)) { e.preventDefault(); goTo(page + 1); } if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); goTo(page - 1); }
      if (e.key === "+" || e.key === "=") setZoom(n => Math.min(3, n + 0.25)); if (e.key === "-") setZoom(n => Math.max(0.5, n - 0.25)); }}
    className={"fixed inset-y-0 m-0 h-dvh max-h-dvh max-w-none overflow-hidden border-0 bg-[#0d1118] p-0 text-slate-100 shadow-2xl backdrop:bg-black/65 " + (expanded || narrow ? "inset-x-0 w-screen" : "left-auto right-0 w-[min(88vw,1280px)]") }>
    <div className="notebook-pdf flex h-full min-h-0 flex-col">
      <header className="relative z-30 shrink-0 border-b border-white/10 bg-[#131a24]">
        <div className="flex min-h-16 items-center gap-3 px-3 py-2 sm:px-5"><button ref={returnButton} className={tool} aria-label="Close PDF and return to task" onClick={close}><ArrowLeft size={19} /><span className="hidden sm:inline">Return to task</span></button><span className="hidden h-7 w-px bg-white/15 sm:block" /><FileText className="hidden shrink-0 text-violet-300 sm:block" size={22} />
          <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold sm:text-base" title={data?.title}>{data?.title ?? sources.find(n => n.id === id)?.title ?? "Opening notebook"}</h2><p className="truncate text-[11px] text-slate-400">{data ? data.author + " · " + data.language + " · Original PDF" : "DSA Club Field Notes"}</p></div>
          {!narrow && <button className={tool} aria-label={expanded ? "Use companion reader" : "Expand PDF reader"} onClick={() => setExpanded(v => !v)}>{expanded ? <Minimize size={17} /> : <Expand size={17} />}</button>}
          <button className={tool + (desk ? " bg-violet-500/20 text-violet-200" : "")} aria-label="Toggle DSA Club Study Desk" aria-expanded={desk} onClick={() => setDesk(v => !v)}>{desk ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}<span className="hidden md:inline">Study Desk</span></button>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto border-t border-white/5 px-2 py-1 sm:px-5">
          <button className={tool} onClick={() => openDesk("contents")} aria-label="Open PDF contents"><List size={17} /><span className="hidden sm:inline">Contents</span></button><button className={tool} onClick={() => openDesk("find")} aria-label="Search complete PDF"><Search size={17} /><span className="hidden sm:inline">Find</span></button><span className="mx-1 h-5 w-px shrink-0 bg-white/10" />
          <button className={tool} disabled={!pdf || zoom <= 0.5} aria-label="Zoom out" onClick={() => setZoom(n => Math.max(0.5, n - 0.25))}><ZoomOut size={17} /></button><span className="min-w-12 text-center text-xs text-slate-300">{Math.round(zoom * 100)}%</span><button className={tool} disabled={!pdf || zoom >= 3} aria-label="Zoom in" onClick={() => setZoom(n => Math.min(3, n + 0.25))}><ZoomIn size={17} /></button>
          <select aria-label="Page fit" value={fit} className="min-h-10 rounded-lg bg-[#1b2533] px-2 text-xs" onChange={e => { setFit(e.target.value as typeof fit); setZoom(1); }}><option value="width">Fit width</option><option value="page">Fit page</option></select>
          <button className={tool} aria-label="Rotate page clockwise" onClick={() => setRotation(n => (n + 90) % 360)}><RotateCw size={17} /></button>
          <button className={tool + (savedPages.includes(page) ? " text-violet-300" : "")} disabled={!pdf} aria-label={savedPages.includes(page) ? "Remove page bookmark" : "Bookmark current page"} aria-pressed={savedPages.includes(page)} onClick={togglePage}><BookmarkPlus size={17} /></button>
          <button className={tool} aria-label="Paper brightness settings" aria-expanded={settings} onClick={() => setSettings(v => !v)}><Sun size={17} /></button>
          {sources.length > 1 && <select aria-label="Choose notebook PDF" className="ml-auto min-h-10 max-w-48 rounded-lg bg-[#1b2533] px-2 text-xs" value={data?.id ?? id} onChange={e => onSwitch(e.target.value)}>{data && !sources.some(s => s.id === data.id) && <option value={data.id}>{data.title}</option>}{sources.map(s => <option key={s.id} value={s.id}>{s.title} · {s.pages} pages</option>)}</select>}
        </div>
        {settings && <div className="flex items-center gap-4 border-t border-white/10 px-5 py-3 text-xs"><label className="flex items-center gap-3">Original paper brightness<input aria-label="Paper brightness" type="range" min="0.55" max="1.15" step="0.05" value={brightness} onChange={e => setBrightness(Number(e.target.value))} /></label><button className="underline" onClick={() => setBrightness(1)}>Reset</button></div>}
        <div role="progressbar" aria-label="Reading position, not mastery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={data ? Math.round(page / data.pages * 100) : 0} className="h-0.5 bg-white/5"><div className="h-full bg-violet-400" style={{ width: data ? String(page / data.pages * 100) + "%" : "0%" }} /></div>
      </header>
      <div className="relative flex min-h-0 flex-1">
        <div ref={viewport} tabIndex={0} aria-label="Original PDF pages" className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain bg-[#080d14] px-3 py-5 outline-none sm:px-8 sm:py-8" onScroll={() => {
          if (frame.current) return; frame.current = requestAnimationFrame(() => { frame.current = 0; const root = viewport.current; if (!root) return; const top = root.getBoundingClientRect().top + Math.min(90, root.clientHeight / 3);
            const item = Array.from(root.querySelectorAll<HTMLElement>("[data-pdf-page]")).find(el => el.getBoundingClientRect().bottom > top); if (item) { const n = Number(item.dataset.pdfPage); currentPage.current = n; setPage(n); } });
        }}>
          {!pdf && !error && <div role="status" className="grid min-h-64 place-content-center gap-4 text-center"><LoaderCircle className="mx-auto animate-spin text-violet-300 motion-reduce:animate-none" /><p>Opening the complete original PDF{loading ? " · " + loading + "%" : "…"}</p><p className="max-w-sm text-sm text-slate-400">Only this notebook is loaded. All its pages will be available.</p></div>}
          {error && <div role="alert" className="mx-auto max-w-lg space-y-4 rounded-2xl border border-rose-400/20 bg-rose-400/5 p-6"><p>{error}</p><button className={tool + " border border-white/20"} onClick={() => { setPdf(null); setRetry(n => n + 1); }}>Retry PDF</button></div>}
          {pdf && engine && <div className="mx-auto w-max space-y-7" style={{ minWidth: "100%" }}><div className="mx-auto w-max space-y-7">{Array.from({ length: pdf.numPages }, (_, i) => <PdfPage key={i + 1} pdf={pdf} engine={engine} number={i + 1} width={width} defaultRatio={rotation % 180 ? paper.height / paper.width : paper.width / paper.height} rotation={rotation} brightness={brightness} query={query} root={viewport} onLinks={receiveLinks} onJump={goTo} />)}</div></div>}
        </div>
        {desk && <aside aria-label="DSA Club Study Desk" className={"z-20 flex min-h-0 flex-col border-l border-white/10 bg-[#131a24] " + (narrow ? "absolute inset-0" : "w-[330px] shrink-0 xl:w-[365px]")}>
          <div className="flex items-center justify-between gap-2 p-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-300">DSA Club Intelligence</p><h3 className="mt-1 font-semibold">Study Desk</h3></div><button className={tool} aria-label="Close Study Desk" onClick={() => setDesk(false)}><X size={17} /></button></div>
          <div role="tablist" aria-label="PDF study tools" className="grid grid-cols-4 border-y border-white/10 text-xs">{(["context", "contents", "find", "practice"] as const).map(key => <button key={key} role="tab" aria-selected={tab === key} className={"min-h-11 border-b-2 px-1 capitalize " + (tab === key ? "border-violet-400 bg-violet-400/10 text-violet-200" : "border-transparent text-slate-400")} onClick={() => setTab(key)}>{key}</button>)}</div>
          <div role="tabpanel" aria-label={tab} className="min-h-0 flex-1 space-y-5 overflow-auto p-4 text-sm">
            {tab === "context" && data && <><section className="space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-4"><p className="text-xs text-slate-400">Complete source · {data.pages} pages</p><h4 className="font-semibold">{data.title}</h4><p className="text-xs leading-relaxed text-slate-400">{sources.find(s => s.id === data.id)?.reason || data.description}</p><button className={tool + " border border-white/15"} aria-pressed={bookmarked} onClick={() => { setBookmarked(v => !v); persist({ page, brightness, savedPages, bookmarked: !bookmarked }); }}>{bookmarked ? <Check size={16} /> : <Bookmark size={16} />}{bookmarked ? "Notebook saved" : "Save this notebook"}</button></section>
              {chapter ? <section className="space-y-3"><p className="text-[10px] font-semibold uppercase tracking-widest text-violet-300">Page {page} · learning context</p><h4 className="font-semibold">{chapter.title}</h4><p className="leading-relaxed text-slate-300">{chapter.purpose}</p>{chapter.description && <details className="rounded-xl border border-white/10 p-3"><summary className="cursor-pointer font-medium">Reviewed diagram explanation</summary><p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-slate-300">{chapter.description}</p></details>}<div className="rounded-xl bg-violet-400/10 p-4"><h5 className="text-xs font-semibold text-violet-200">Try a recall check</h5><p className="mt-2 text-xs leading-relaxed text-slate-300">{chapter.recallPrompt}</p></div></section> : <section className="space-y-2"><h4 className="font-medium">Make this page active learning</h4><p className="text-xs leading-relaxed text-slate-400">Explain the state in your own words. Trace a small example, identify the safe next move, then test a boundary case before practising.</p></section>}
              {data.context.topics.length > 0 && <section><h4 className="mb-2 text-xs font-semibold text-slate-400">Connected learning</h4><div className="flex flex-wrap gap-2">{data.context.topics.map(t => <Link className="rounded-lg border border-white/10 px-3 py-2 text-xs hover:border-violet-400" key={t.href} href={t.href}>{t.title}</Link>)}</div>{data.context.patterns.map(p => <Link key={p.href} className="mt-2 block rounded-lg bg-white/5 p-3 text-xs hover:bg-white/10" href={p.href}>Understand {p.title} →</Link>)}</section>}
              {data.context.missions.length > 0 && <details><summary className="cursor-pointer text-xs font-semibold text-slate-400">Relevant mission stages</summary>{data.context.missions.map(m => <Link key={m.href} href={m.href} className="mt-2 block text-xs text-violet-200 underline">{m.title}</Link>)}</details>}
              {data.layoutIssues.length > 0 && <details className="rounded-lg border border-amber-300/15 p-3"><summary className="cursor-pointer text-xs text-amber-200">Original source quality notes</summary><ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-400">{data.layoutIssues.map((issue, i) => <li key={i}>{issue}</li>)}</ul></details>}
              <p className="border-t border-white/10 pt-4 text-[11px] leading-relaxed text-slate-500">Reading position is separate from demonstrated understanding. Reading and these recall prompts do not complete practice, checkpoints or reviews.</p>
            </>}
            {tab === "contents" && <><h4 className="font-semibold">Navigate the whole notebook</h4>{savedPages.length > 0 && <section><p className="mb-2 text-xs text-violet-300">Bookmarked pages</p><div className="flex flex-wrap gap-2">{savedPages.map(n => <button className="rounded-lg bg-violet-400/15 px-3 py-2" key={n} onClick={() => { goTo(n); if (narrow) setDesk(false); }}>Page {n}</button>)}</div></section>}
              <nav aria-label="PDF table of contents" className="space-y-1">{(outline.length ? outline : data?.chapters.map(c => ({ title: c.title, page: c.page, depth: 0 })) ?? []).map((item, i) => <button key={i} className="flex w-full gap-3 rounded-lg px-3 py-3 text-left text-xs hover:bg-white/5" style={{ paddingLeft: 12 + Math.min(item.depth, 3) * 10 }} onClick={() => { goTo(item.page); if (narrow) setDesk(false); }}><span className="flex-1">{item.title}</span><span className="text-slate-500">{item.page}</span></button>)}</nav><p className="text-xs text-slate-500">Every page is available with the page-number control, including pages outside these contents entries.</p></>}
            {tab === "find" && <><label className="block space-y-2"><span className="font-semibold">Search this complete PDF</span><input aria-label="Search text in PDF" value={query} onChange={e => setQuery(e.target.value)} placeholder="An invariant, example or keyword…" className="min-h-11 w-full rounded-xl border border-white/15 bg-[#0d1118] px-3 text-sm outline-none focus:border-violet-400" /></label><p role="status" className="text-xs text-slate-400">{searching ? "Searching page " + searchProgress + " of " + (pdf?.numPages ?? "…") : query.trim().length < 2 ? "Enter at least two characters. Search runs inside this notebook." : hits.length + " matching pages"}</p><div className="space-y-2">{hits.map(hit => <button className="w-full rounded-xl border border-white/10 p-3 text-left hover:border-violet-400/50" key={hit.page} onClick={() => { goTo(hit.page); if (narrow) setDesk(false); }}><span className="text-xs font-semibold text-violet-300">Page {hit.page}</span><p className="mt-2 text-xs leading-relaxed text-slate-300">…{hit.text}…</p></button>)}</div></>}
            {tab === "practice" && data && <><h4 className="font-semibold">{currentProblems.length && !showAllProblems ? "Problems linked on this page" : "Practice from this notebook"}</h4><p className="text-xs leading-relaxed text-slate-400">Source links are matched to actual published DSA Club problems. Launching practice here starts or resumes an assisted attempt; your original evidence stays intact.</p>{!problems.length && <p className="text-xs text-slate-400">This page has no matched local problems. Use connected topics for their regular practice sequence.</p>}<ul className="space-y-3">{problems.map(p => <li className="rounded-xl border border-white/10 p-3" key={p.url}><p className="font-medium">{p.title}</p>{p.status && <p className="mt-1 text-[11px] text-slate-400">{p.status}</p>}<div className="mt-3 flex flex-col items-start gap-2 text-xs">{p.href && <button disabled={Boolean(practiceBusy)} className="text-violet-200 underline disabled:opacity-50" onClick={() => void practice(p.url)}>{practiceBusy === p.url ? "Opening attempt…" : "Practice in DSA Club →"}</button>}<a href={p.url} target="_blank" rel="noopener noreferrer" className="text-slate-400 underline">{p.href ? "Original problem on LeetCode ↗" : "External problem on LeetCode ↗"}</a></div></li>)}</ul><button className={tool + " w-full border border-white/10"} onClick={() => setShowAllProblems(v => !v)}>{showAllProblems ? "Show relevant matches" : "All linked problems (" + data.problems.length + ")"}</button></>}
          </div>
        </aside>}
      </div>
      {saveError && <div role="status" className="flex shrink-0 items-center justify-between gap-3 border-t border-amber-300/20 bg-amber-400/10 px-4 py-2 text-xs text-amber-100"><span>{saveError}</span><button className="underline" onClick={() => { if (latest.current) persist(latest.current); }}>Retry saving</button></div>}
      <footer className="z-30 flex min-h-14 shrink-0 items-center justify-between gap-2 border-t border-white/10 bg-[#131a24] px-2 py-1 sm:px-5"><button className={tool} aria-label="Previous PDF page" disabled={!pdf || page <= 1} onClick={() => goTo(page - 1)}><ChevronLeft size={18} /><span className="hidden sm:inline">Previous</span></button><form className="flex items-center gap-2 text-xs text-slate-400" onSubmit={e => { e.preventDefault(); const target = Number(draftPage); if (Number.isFinite(target)) goTo(target); else setDraftPage(String(page)); }}><label htmlFor="notebook-page-number">Page</label><input id="notebook-page-number" aria-label="Go to PDF page" inputMode="numeric" type="number" min={1} max={data?.pages ?? 1} value={draftPage} onChange={e => setDraftPage(e.target.value)} onBlur={() => { if (Number.isInteger(Number(draftPage))) goTo(Number(draftPage)); }} className="h-9 w-16 rounded-lg border border-white/15 bg-[#0d1118] text-center text-sm text-white" /><span>of {data?.pages ?? "…"}</span><button type="submit" className="rounded-lg bg-white/10 px-2 py-2 text-xs text-white">Go</button></form><button className={tool} aria-label="Next PDF page" disabled={!pdf || page >= pdf.numPages} onClick={() => goTo(page + 1)}><span className="hidden sm:inline">Next</span><ChevronRight size={18} /></button></footer>
      <style>{".notebook-pdf .textLayer{position:absolute;inset:0}.notebook-pdf .notebook-find-hit{background:rgba(250,204,21,.45)}.notebook-pdf .textLayer ::selection{background:rgba(139,92,246,.35)}"}</style>
    </div>
  </dialog>;
}
