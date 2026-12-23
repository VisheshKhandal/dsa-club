"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask, TextLayer } from "pdfjs-dist";
import type * as PdfEngine from "pdfjs-dist";

export type PdfLink = { title: string; page?: number; url?: string };
export async function destinationPage(pdf: PDFDocumentProxy, destination: unknown): Promise<number | null> {
  try {
  const value = typeof destination === "string" ? await pdf.getDestination(destination) : destination;
  if (!Array.isArray(value) || !value.length) return null;
  const index = typeof value[0] === "number" ? value[0] : await pdf.getPageIndex(value[0]);
  return Number.isInteger(index) && index >= 0 && index < pdf.numPages ? index + 1 : null;
  } catch { return null; }
}
export function PdfPage({ pdf, engine, number, width, defaultRatio, rotation, brightness, query, root, onLinks, onJump }: {
  pdf: PDFDocumentProxy; engine: typeof PdfEngine; number: number; width: number; defaultRatio: number; rotation: number; brightness: number; query: string;
  root: React.RefObject<HTMLDivElement | null>; onLinks: (page: number, links: PdfLink[]) => void; onJump: (page: number) => void;
}) {
  const article = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), textContainer = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false), [ratio, setRatio] = useState(defaultRatio), [status, setStatus] = useState("loading"), [retry, setRetry] = useState(0);
  const [text, setText] = useState(""), [links, setLinks] = useState<PdfLink[]>([]);
  const [renderError, setRenderError] = useState("");
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setNear(entries[0].isIntersecting), { root: root.current, rootMargin: "650px 0px" });
    if (article.current) observer.observe(article.current);
    return () => observer.disconnect();
  }, [root]);
  useEffect(() => {
    if (!near) return;
    let cancelled = false, rendering: RenderTask | undefined, layer: TextLayer | undefined;
    const element = canvas.current, container = textContainer.current;
    if (!element || !container) return;
    setStatus("loading"); setRenderError("");
    void (async () => {
      const page = await pdf.getPage(number); if (cancelled) return;
      const natural = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
      const viewport = page.getViewport({ scale: width / natural.width, rotation: (page.rotate + rotation) % 360 });
      setRatio(viewport.width / viewport.height);
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8000000 / (viewport.width * viewport.height)));
      element.width = Math.ceil(viewport.width * pixelRatio); element.height = Math.ceil(viewport.height * pixelRatio);
      container.replaceChildren();
      container.style.setProperty("--scale-factor", String(viewport.scale));
      container.style.setProperty("--total-scale-factor", String(viewport.scale));
      container.style.setProperty("--user-unit", "1");
      rendering = page.render({ canvas: element, viewport, transform: [pixelRatio, 0, 0, pixelRatio, 0, 0], annotationMode: engine.AnnotationMode.ENABLE });
      await rendering.promise; if (cancelled) return;
      const content = await page.getTextContent(); if (cancelled) return;
      setText(content.items.map(item => "str" in item ? item.str : "").join(" "));
      layer = new engine.TextLayer({ container, viewport, textContentSource: content });
      await layer.render().catch(() => {}); if (cancelled) return;
      setStatus("ready");
      const annotations = await page.getAnnotations({ intent: "display" });
      const native: PdfLink[] = [];
      for (const annotation of annotations as { subtype?: string; url?: string; dest?: unknown }[]) {
        if (annotation.subtype !== "Link") continue;
        if (annotation.url) {
          try { const url = new URL(annotation.url); if (["http:", "https:"].includes(url.protocol)) native.push({ title: url.hostname === "leetcode.com" ? "Original problem on LeetCode" : url.hostname, url: url.href }); } catch { /* Ignore document actions and unsafe URLs. */ }
        } else if (annotation.dest) {
          const pageNumber = await destinationPage(pdf, annotation.dest);
          if (pageNumber) native.push({ title: "Go to source page " + pageNumber, page: pageNumber });
        }
      }
      if (!cancelled) { const unique = native.filter((l, i) => native.findIndex(x => x.url === l.url && x.page === l.page) === i); setLinks(unique); onLinks(number, unique); }
    })().catch(error => { if (!cancelled && error?.name !== "RenderingCancelledException") { setRenderError(error instanceof Error ? error.message : "PDF rendering failed"); setStatus("error"); } });
    return () => { cancelled = true; rendering?.cancel(); layer?.cancel(); container.replaceChildren(); element.width = 0; element.height = 0; };
  }, [pdf, engine, number, width, rotation, near, retry, onLinks]);
  useEffect(() => {
    const needle = query.trim().toLowerCase();
    for (const span of textContainer.current?.querySelectorAll("span") ?? []) span.classList.toggle("notebook-find-hit", Boolean(needle && span.textContent?.toLowerCase().includes(needle)));
  }, [query, status]);
  return <article ref={article} data-pdf-page={number} data-render-state={near ? status : "deferred"} data-render-error={renderError || undefined} aria-label={"PDF page " + number} className="scroll-mt-4 space-y-3" style={{ width }}>
    <div className="flex items-center justify-between text-xs text-(--color-text-muted)"><span>Page {number}</span><span>{pdf.numPages} pages in original PDF</span></div>
    <div className="relative overflow-hidden rounded-md bg-[#faf8ee] shadow-lg ring-1 ring-black/10" style={{ aspectRatio: ratio, filter: "brightness(" + brightness + ")" }}>
      {near && <><canvas ref={canvas} aria-hidden="true" className="block h-full w-full" /><div ref={textContainer} className="textLayer" /></>}
      {near && status === "loading" && <div role="status" className="absolute inset-0 grid place-items-center bg-stone-50/80 text-sm text-stone-700">Rendering original PDF page {number}…</div>}
      {near && status === "error" && <div role="alert" className="absolute inset-0 grid place-items-center p-6 text-stone-900"><button className="rounded-lg border border-stone-400 px-4 py-3" onClick={() => setRetry(n => n + 1)}>Page unavailable. Retry page {number}</button></div>}
    </div>
    {near && status === "ready" && <details className="rounded-lg bg-(--color-surface-2) px-3 py-2 text-sm"><summary className="cursor-pointer text-(--color-text-secondary)">Readable text & page links</summary><p className="my-2 text-xs text-(--color-text-muted)">Text follows the original PDF and may have reading-order errors. Reviewed diagram explanations appear in the Study Desk where available.</p><p className="whitespace-pre-wrap leading-relaxed">{text || "This page contains visual material without a text layer."}</p>{links.length > 0 && <nav aria-label={"Links on page " + number} className="mt-3 flex flex-wrap gap-2">{links.map((link, i) => link.page ? <button key={i} className="rounded border px-3 py-2 underline" onClick={() => onJump(link.page!)}>{link.title}</button> : <a key={i} className="rounded border px-3 py-2 underline" href={link.url} target="_blank" rel="noopener noreferrer">{link.title} ↗</a>)}</nav>}</details>}
  </article>;
}
