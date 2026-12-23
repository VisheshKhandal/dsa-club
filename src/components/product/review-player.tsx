"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Lightbulb, Pause, Play, RotateCcw } from "lucide-react";
import type { ReviewOverview, ReviewSessionDTO } from "@/features/revision/types";
import type { SessionAction } from "@/features/revision/services/review-session.service";
import { FieldNotesEntry } from "@/components/learning/field-notes";
import { useLearnerSync } from "@/components/sync/learner-sync-context";
import { reviewButton, reviewFetch, reviewSecondary } from "./review-dashboard";

export function ReviewPlayer({ sessionId }: { sessionId: string }) {
  const [data, setData] = useState<ReviewSessionDTO | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [response, setResponse] = useState(""), [retry, setRetry] = useState(""), [rating, setRating] = useState<number | null>(null), [saved, setSaved] = useState(true);
  const [overview, setOverview] = useState<ReviewOverview | null>(null);
  const [initializedAttempt, setInitializedAttempt] = useState<string | null>(null), [saveTick, setSaveTick] = useState(0);
  const responseRef = useRef(response); responseRef.current = response;
  const heading = useRef<HTMLHeadingElement>(null), running = useRef<Promise<unknown> | null>(null), draftVersion = useRef(0), savedText = useRef("");
  const latest = useRef(data); latest.current = data;
  const { broadcastUpdate } = useLearnerSync();
  const url = `/api/v1/review/sessions/${sessionId}`;
  const reload = async () => { try { const result = await reviewFetch<ReviewSessionDTO>(url); setData(result); draftVersion.current = result.current?.draftVersion ?? 0; setError(""); } catch (e) { setError((e as Error).message); } };
  useEffect(() => { void reload(); /* session identity, not player rerenders */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  const attemptId = data?.current?.id;
  useEffect(() => {
    const current = latest.current?.current;
    if (!current) return;
    const backup = sessionStorage.getItem(`review-draft:${current.id}`);
    const text = current.committed ? current.response : backup ?? current.draft;
    setResponse(text); savedText.current = current.draft; setRetry(current.retry); setRating(null); setSaved(text === current.draft); draftVersion.current = current.draftVersion; setInitializedAttempt(current.id);
    heading.current?.focus();
  }, [attemptId]);
  const committed = data?.current?.committed;
  useEffect(() => { if (committed) heading.current?.focus(); }, [committed]);

  const saveDraft = async () => {
    const current = latest.current?.current;
    if (!current || current.committed || response === savedText.current) return;
    const text = response;
    const result = await reviewFetch<ReviewSessionDTO>(url, { action: "draft", attemptId: current.id, response: text, version: draftVersion.current });
    draftVersion.current = result.current?.draftVersion ?? draftVersion.current;
    savedText.current = text; setSaved(responseRef.current === text); setData(result);
  };
  useEffect(() => {
    if (!attemptId || initializedAttempt !== attemptId || data?.current?.committed || busy || error || response === savedText.current) return;
    sessionStorage.setItem(`review-draft:${attemptId}`, response); setSaved(false);
    const timer = setTimeout(() => {
      if (running.current) return;
      const promise = saveDraft().catch(e => setError((e as Error).message)).finally(() => { running.current = null; setSaveTick(n => n + 1); });
      running.current = promise;
    }, 800);
    return () => clearTimeout(timer);
    // Save only on draft changes. The version ref is advanced by each acknowledged write.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, attemptId, busy, data?.current?.committed, initializedAttempt, saveTick]);
  useEffect(() => {
    if (!attemptId || data?.status !== "active") return;
    const heartbeat = () => { if (document.visibilityState === "visible" && !running.current) void reviewFetch(url, { action: "heartbeat", attemptId }).catch(() => {}); };
    heartbeat(); const timer = setInterval(heartbeat, 15000);
    return () => clearInterval(timer);
  }, [attemptId, data?.status, url]);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (!saved) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard);
  }, [saved]);
  useEffect(() => { if (data && ["completed", "ended"].includes(data.status)) void reviewFetch<ReviewOverview>("/api/v1/review").then(setOverview).catch(() => {}); }, [data?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (action: SessionAction["action"], extra: Partial<SessionAction> = {}) => {
    if (busy) return; setBusy(true); setError("");
    try {
      await running.current;
      if (["pause", "end"].includes(action)) await saveDraft();
      const result = await reviewFetch<ReviewSessionDTO>(url, { action, attemptId, ...extra });
      setData(result); draftVersion.current = result.current?.draftVersion ?? 0;
      if (action === "commit") sessionStorage.removeItem(`review-draft:${attemptId}`);
      if (action === "finalize") broadcastUpdate({ type: "LEARNER_MUTATION_COMMITTED", commandId: `review-${attemptId}`, entityType: "revision", entityId: data!.current!.queueId });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const alert = error && <div role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm text-amber-200">{error}<button className="ml-3 underline" onClick={() => void reload()}>Reload saved state</button></div>;
  if (!data) return <div className="mx-auto max-w-2xl py-12">{alert || <p role="status">Opening your saved review…</p>}<Link className={reviewSecondary + " mt-5"} href="/revision">Back to review</Link></div>;
  const completed = data.items.filter(i => i.state === "completed"), skipped = data.items.filter(i => i.state === "skipped");
  const c = data.current;
  if (["completed", "ended"].includes(data.status)) return <div className="mx-auto max-w-2xl space-y-6 pb-36 sm:pb-12">
    <CheckCircle2 className="text-(--accent-lime)" size={36} /><h1 tabIndex={-1} ref={heading} className="text-3xl font-bold">{completed.length ? "Your review is saved" : "Session ended"}</h1>
    <p className="text-sm leading-relaxed text-(--text-secondary)">{completed.length} {completed.length === 1 ? "check" : "checks"} completed · {completed.filter(i => i.result && i.result.grade >= 3 && !i.result.assisted).length} recalled without recorded help · {completed.filter(i => i.result?.assisted).length} with help. {skipped.length > 0 && `${skipped.length} skipped checks remain pending.`}</p>
    <ul className="divide-y divide-(--border-subtle)">{completed.map(i => <li key={i.id} className="py-4"><p className="font-semibold">{i.title}</p><p className="mt-2 text-xs text-(--text-secondary)">{i.result!.grade < 3 ? "Needs reinforcement" : i.result!.assisted ? "Practiced with help" : "Recalled"} · {i.result!.evaluation === "rubric" ? "Rubric evaluated" : "Self-assessed"} · next review {new Date(i.result!.dueAt).toLocaleDateString("en-IN", { timeZone: overview?.timezone || "Asia/Kolkata", day: "numeric", month: "short" })}</p></li>)}</ul>
    {overview && <p className="text-sm text-(--text-secondary)">{overview.totalDue ? `${overview.totalDue} reviews remain due in your backlog. Today’s saved work is complete.` : "No more reviews are due right now."}</p>}
    <div className="flex flex-wrap gap-3"><Link className={reviewButton} href="/dashboard">Continue today’s plan <ArrowRight size={16} /></Link><Link className={reviewSecondary} href="/revision">Review overview</Link></div>{alert}
  </div>;
  if (data.status === "paused") return <div className="mx-auto max-w-2xl space-y-5 py-12"><Pause className="text-(--accent-lime)" /><h1 className="text-2xl font-bold">Your place is saved</h1><p className="text-sm text-(--text-secondary)">{completed.length} of {data.items.length} checks completed. Resume whenever you’re ready.</p><button className={reviewButton} disabled={busy} onClick={() => void act("resume")}><Play size={16} />Resume review</button><Link className={reviewSecondary + " ml-3"} href="/revision">Back to review</Link>{alert}</div>;
  if (!c) return <div className="mx-auto max-w-2xl space-y-4"><h1 className="text-xl font-bold">This activity is unavailable</h1><p>Your saved results are preserved.</p><button className={reviewSecondary} onClick={() => void reload()}>Reload session</button>{alert}</div>;
  if (c.unavailable) return <div className="mx-auto max-w-2xl space-y-5 py-12"><h1 className="text-2xl font-bold">This source is no longer available</h1><p className="text-sm text-(--text-secondary)">Your original response and completed work are preserved. This activity will not advance its schedule.</p><button className={reviewButton} disabled={busy} onClick={() => void act("skip")}>Leave unavailable activity</button>{alert}</div>;
  return <div className="mx-auto max-w-2xl space-y-6 pb-36 sm:pb-16">
    <header className="flex flex-wrap items-center justify-between gap-3"><Link href="/revision" className="inline-flex min-h-11 items-center gap-2 text-sm text-(--text-secondary)"><ArrowLeft size={16} />Review</Link><span className="text-xs text-(--text-muted)">{completed.length + skipped.length + 1} of {data.items.length} checks</span><button className={reviewSecondary} disabled={busy} onClick={() => void act("pause")}><Pause size={15} />Pause</button></header>
    <div className="h-1 rounded-full bg-(--bg-surface-raised)" role="progressbar" aria-label="Checks completed" aria-valuenow={completed.length + skipped.length} aria-valuemin={0} aria-valuemax={data.items.length}><div className="h-full rounded-full bg-(--accent-lime)" style={{ width: `${(completed.length + skipped.length) / data.items.length * 100}%` }} /></div>
    {alert}<section className="rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-5 sm:p-7">
      <p className="text-xs uppercase tracking-wider text-(--accent-lime)">{c.committed ? "Check & understand" : "Your attempt"} · {c.prompt.activity.replaceAll("_", " ")} · ~{c.prompt.minutes} min</p>
      <h1 ref={heading} tabIndex={-1} className="mt-3 text-xl font-bold outline-none">{c.prompt.title}</h1><p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-(--text-primary)">{c.prompt.question}</p>
      {!c.committed ? <div className="mt-6 space-y-4">{c.prompt.options ? <fieldset><legend className="sr-only">Choose an answer</legend><div className="space-y-3">{c.prompt.options.map(o => <label key={o.key} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-(--border-subtle) p-4 text-sm"><input className="mt-1 accent-lime-400" type="radio" name="answer" value={o.key} checked={response === o.key} disabled={busy} onChange={() => { setResponse(o.key); setSaved(false); sessionStorage.setItem(`review-draft:${c.id}`, o.key); }} />{o.text}</label>)}</div></fieldset> : <><label htmlFor="review-response" className="text-sm font-medium">Your reasoning</label><textarea id="review-response" value={response} onChange={e => { setResponse(e.target.value); setSaved(false); sessionStorage.setItem(`review-draft:${c.id}`, e.target.value); }} disabled={busy} maxLength={10000} rows={6} placeholder="Explain your reasoning before checking the reference…" className="w-full rounded-xl border border-(--border-subtle) bg-(--bg-app) p-4 text-sm leading-relaxed focus:outline-2 focus:outline-(--focus-ring)" /></>}
      <p className="text-xs text-(--text-muted)" role="status">{saved ? "Draft saved" : "Saving draft…"}</p>
      {c.help && <aside className="rounded-xl border border-amber-400/25 p-4 text-sm leading-relaxed"><p className="mb-2 font-semibold">Hint · assistance recorded</p>{c.help}</aside>}
      <div className="flex flex-wrap gap-3"><button className={reviewButton} disabled={busy || !response.trim()} onClick={() => void act("commit", { response })}>Check answer <ArrowRight size={15} /></button><button className={reviewSecondary} disabled={busy} onClick={() => void act("commit", { response: "", dontRemember: true })}>I don’t remember</button></div>
      <div className="flex flex-wrap justify-between gap-3"><button className="inline-flex min-h-11 items-center gap-2 text-sm text-(--text-secondary)" disabled={busy || Boolean(c.help)} onClick={() => void act("hint")}><Lightbulb size={15} />Request a hint</button><button className="min-h-11 text-xs text-(--text-muted) underline" disabled={busy} onClick={() => void act("skip")}>Skip · keep pending</button></div></div> : <div className="mt-6 space-y-6">
        <div><h2 className="text-sm font-semibold">Your original answer</h2><p className="mt-2 whitespace-pre-wrap rounded-xl bg-(--bg-app) p-4 text-sm">{c.dontRemember ? "I don’t remember" : c.prompt.options?.find(o => o.key === c.response)?.text || c.response}</p><p className="mt-2 text-xs text-(--text-secondary)">{c.assisted ? "Help was used before commitment." : "No help was recorded before commitment."}</p></div>
        {c.feedback && <><div aria-live="polite"><h2 className="text-base font-semibold">{c.dontRemember ? "Let’s rebuild the idea" : c.feedback.correct === null ? "Compare your reasoning" : c.feedback.correct ? "Your answer matches the reference" : "A useful gap to revisit"}</h2><p className="mt-3 text-sm leading-relaxed">{c.feedback.explanation}</p><ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-(--text-secondary)">{c.feedback.criteria.map(point => <li key={point}>{point}</li>)}</ul></div>
        {c.feedback.correct === null && !c.dontRemember && <fieldset><legend className="text-sm font-semibold">How did your original answer compare? · Self-assessed</legend><div className="mt-3 grid grid-cols-2 gap-2">{[[1, "Again · missed key points"], [3, "Hard · correct, slow recall"], [4, "Good · correct with effort"], [5, "Easy · fluent and correct"]].map(([value, label]) => <label key={value} className="flex min-h-12 items-center gap-2 rounded-xl border border-(--border-subtle) p-3 text-xs"><input type="radio" name="rating" value={value} checked={rating === value} onChange={() => setRating(Number(value))} />{label}</label>)}</div></fieldset>}
        <details><summary className="min-h-11 cursor-pointer py-3 text-sm text-(--text-secondary)"><RotateCcw size={14} className="mr-2 inline" />Try explaining it again · optional learning retry</summary><textarea aria-label="Learning retry" rows={4} value={retry} maxLength={10000} onChange={e => setRetry(e.target.value)} className="w-full rounded-xl border border-(--border-subtle) bg-(--bg-app) p-3 text-sm" /><button className={reviewSecondary} disabled={busy} onClick={() => void act("retry", { response: retry })}>Save learning retry</button><p className="mt-2 text-xs text-(--text-muted)">This never replaces your first answer or its outcome.</p></details>
        <FieldNotesEntry type={c.feedback.sourceType as "topic" | "pattern" | "problem" | "mission"} slug={c.feedback.sourceSlug} />
        <button className={reviewButton + " w-full scroll-mb-32"} disabled={busy || (c.feedback.correct === null && !c.dontRemember && rating === null)} onClick={() => void act("finalize", { rating: rating ?? undefined })}>{busy ? "Saving outcome…" : "Save outcome & continue"}<ArrowRight size={16} /></button></>}
      </div>}
    </section><div className="flex flex-wrap items-center justify-between gap-3 text-xs text-(--text-muted)"><span>Your answers stay private. No mastery score is inferred from reading.</span>{!c.committed && <button className="min-h-11 underline" disabled={busy} onClick={() => void act("end")}>Finish for now</button>}</div>
  </div>;
}
