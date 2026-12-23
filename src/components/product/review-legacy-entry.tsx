"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { reviewFetch, reviewButton } from "./review-dashboard";
export function ReviewLegacyEntry({ queueId }: { queueId: string }) {
  const router = useRouter(), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <div className="mx-auto max-w-xl space-y-5 py-10"><h1 className="text-2xl font-bold">Start this review</h1><p className="text-sm text-(--text-secondary)">We’ll check its availability and restore any unfinished session first.</p><button className={reviewButton} disabled={busy} onClick={async () => { setBusy(true); setError(""); try { const s = await reviewFetch<{ id: string }>("/api/v1/review/sessions", { queueId }); router.replace(`/revision/run/${s.id}`); } catch (e) { setError((e as Error).message); setBusy(false); } }}>{busy ? "Opening…" : "Start or resume"}</button>{error && <p role="alert" className="text-sm text-amber-300">{error}</p>}<Link className="block text-sm underline" href="/revision">Review overview</Link></div>;
}
