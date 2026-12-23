"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Clock3,
  RotateCcw,
  Check,
  CheckCircle2,
  History,
  Sparkles,
  Brain,
  Code,
  Layers,
  BookOpen,
  Zap,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Calendar,
} from "lucide-react";
import type { ReviewOverview, ReviewCandidate } from "@/features/revision/types";
import type { getReviewHistory } from "@/features/revision/services/review-history.service";

export const reviewButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-(--accent-lime) px-5 py-3 text-sm font-bold text-[#0B0F14] hover:brightness-95 disabled:opacity-50 transition-all focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--focus-ring) active:scale-[0.98]";

export const reviewSecondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-(--border-subtle) bg-(--bg-surface) px-4 py-2.5 text-sm font-medium text-(--text-primary) hover:border-(--border-strong) hover:bg-(--bg-surface-raised) disabled:opacity-50 transition-all";

export async function reviewFetch<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" }
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Could not load review. Please retry.");
  return data;
}

export function getEntityStyle(type: string) {
  switch (type?.toLowerCase()) {
    case "problem":
      return {
        label: "Problem",
        icon: Code,
        color: "text-cyan-300",
        bg: "bg-cyan-500/10 border-cyan-500/25",
        subtitle: "Approach reconstruction → Complexity → Edge cases",
      };
    case "pattern":
      return {
        label: "Pattern",
        icon: Layers,
        color: "text-emerald-300",
        bg: "bg-emerald-500/10 border-emerald-500/25",
        subtitle: "Signal recognition → Monotonic progression → Invariants",
      };
    case "mission":
      return {
        label: "Mission",
        icon: BookOpen,
        color: "text-purple-300",
        bg: "bg-purple-500/10 border-purple-500/25",
        subtitle: "Takeaways → Intuition check → Reflection",
      };
    case "topic":
    default:
      return {
        label: "Topic",
        icon: Brain,
        color: "text-amber-300",
        bg: "bg-amber-500/10 border-amber-500/25",
        subtitle: "Mental model recall → Invariant proof → Complexity",
      };
  }
}

export function getGradeBadge(grade: number) {
  if (grade >= 5) return { label: "Easy · Perfect recall", color: "text-emerald-300 bg-emerald-500/10 border-emerald-500/25" };
  if (grade >= 4) return { label: "Good · Recalled with effort", color: "text-cyan-300 bg-cyan-500/10 border-cyan-500/25" };
  if (grade >= 3) return { label: "Hard · Struggled to recall", color: "text-amber-300 bg-amber-500/10 border-amber-500/25" };
  return { label: "Again · Missed key points", color: "text-rose-300 bg-rose-500/10 border-rose-500/25" };
}

function ReviewCardItem({
  item,
  start,
  pending,
}: {
  item: ReviewCandidate;
  start: (id: string) => void;
  pending: boolean;
}) {
  const style = getEntityStyle(item.entityType);
  const Icon = style.icon;

  return (
    <li className="group rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 transition-all hover:border-(--border-strong) hover:bg-(--bg-surface-raised) sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className={`p-2.5 rounded-xl border shrink-0 mt-0.5 ${style.bg} ${style.color}`}>
            <Icon className="size-4" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${style.bg} ${style.color}`}>
                {style.label}
              </span>
              {item.sourceTitle && item.activity !== "pattern_identification" && (
                <span className="text-xs text-(--text-muted) font-medium truncate max-w-[200px]">
                  · {item.sourceTitle}
                </span>
              )}
              {item.repair && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-amber-500/10 border-amber-500/25 text-amber-300">
                  Needs reinforcement
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] text-(--text-muted)">
                <Clock className="size-3" />
                ~{item.minutes > 0 ? item.minutes : 3} min
              </span>
            </div>
            <h3 className="text-base font-bold text-(--text-primary) group-hover:text-(--accent-lime) transition-colors truncate">
              {item.title}
            </h3>
            <p className="text-xs text-(--text-secondary) leading-relaxed">
              {item.reason || style.subtitle}
            </p>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end">
          {item.available ? (
            <button
              className={reviewSecondary + " text-xs font-bold shrink-0"}
              disabled={pending}
              onClick={() => start(item.id)}
            >
              <span>Review item</span>
              <ArrowRight className="size-3.5 ml-1" />
            </button>
          ) : (
            <span className="text-xs text-(--text-muted) italic">Source reference unavailable</span>
          )}
        </div>
      </div>
    </li>
  );
}

export function ReviewDashboard({ data }: { data: ReviewOverview }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getReviewHistory>> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);

  const start = async (queueId?: string, budget?: number) => {
    setPending(true);
    setError("");
    try {
      const result = await reviewFetch<{ id: string }>("/api/v1/review/sessions", {
        queueId,
        budget,
      });
      router.push(`/revision/run/${result.id}`);
    } catch (e) {
      setError((e as Error).message);
      setPending(false);
    }
  };

  const loadHistory = async (more = false) => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const result = await reviewFetch<NonNullable<typeof history>>(
        `/api/v1/review/history${more && history?.nextCursor ? `?cursor=${history.nextCursor}` : ""}`
      );
      setHistory((old) => (more && old ? { ...result, items: [...old.items, ...result.items] } : result));
    } catch (e) {
      setHistoryError((e as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const [backlogItems, setBacklogItems] = useState(data.backlog);
  const [backlogCursor, setBacklogCursor] = useState(data.backlogCursor);
  const [backlogBusy, setBacklogBusy] = useState(false);

  const moreBacklog = async () => {
    setBacklogBusy(true);
    setError("");
    try {
      const page = await reviewFetch<{ items: ReviewCandidate[]; nextCursor: string | null }>(
        `/api/v1/review/backlog?after=${backlogCursor}`
      );
      setBacklogItems((old) => [
        ...old,
        ...page.items.filter((i) => !old.some((c) => c.id === i.id)),
      ]);
      setBacklogCursor(page.nextCursor);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBacklogBusy(false);
    }
  };

  const selectedIds = new Set(data.selected.map((c) => c.id));
  const backlog = backlogItems.filter((c) => !selectedIds.has(c.id));
  const date = (s: string) =>
    new Intl.DateTimeFormat("en-IN", {
      timeZone: data.timezone,
      month: "short",
      day: "numeric",
    }).format(new Date(s));

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16">
      {/* 1. Header with History Toggle */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-(--accent-lime)/10 border border-(--accent-lime)/25 text-(--accent-lime)">
              <Sparkles className="size-3.5" />
              <span>Spaced Retention</span>
            </span>
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-(--text-primary) sm:text-4xl">
            Review
          </h1>
          <p className="mt-2 text-sm text-(--text-secondary) max-w-xl leading-relaxed">
            Targeted active recall sessions to consolidate mental models, verify invariant boundaries, and prevent algorithmic memory decay before it begins.
          </p>
        </div>

        <button
          className={reviewSecondary}
          onClick={() => {
            setHistoryOpen((v) => !v);
            if (!history) void loadHistory();
          }}
          aria-expanded={historyOpen}
        >
          <History className="size-4 text-(--accent-lime)" />
          <span>Review History</span>
          {historyOpen ? <ChevronUp className="size-4 ml-1" /> : <ChevronDown className="size-4 ml-1" />}
        </button>
      </header>

      {/* 2. Primary Session Area (Hero Card) */}
      <section
        className="rounded-2xl border border-(--border-strong) bg-(--bg-surface-raised) p-6 sm:p-8 shadow-sm relative overflow-hidden"
        aria-labelledby="today-review-heading"
      >
        <div className="max-w-2xl space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-(--accent-lime)">
            <RotateCcw className="size-3.5" />
            {data.activeSession
              ? "Saved session in progress"
              : data.selected.length
              ? "Selected for today"
              : "Review queue status"}
          </div>

          <h2 id="today-review-heading" className="text-2xl sm:text-3xl font-extrabold text-(--text-primary) tracking-tight">
            {data.activeSession
              ? "Pick up where you left off"
              : data.selected.length
              ? "Today’s review"
              : !data.hasLearned
              ? "Your first review starts with learning"
              : data.totalDue
              ? "Your reviews are safely queued"
              : "You’re completely up to date"}
          </h2>

          <p className="text-sm leading-relaxed text-(--text-secondary)">
            {data.activeSession
              ? `${data.activeSession.completed} of ${data.activeSession.total} checks saved. Your original answers, drafts, and evaluations are preserved.`
              : data.selected.length
              ? `${data.selected.length} specific ${
                  data.selected.length === 1 ? "check" : "checks"
                } · About ${data.estimatedMinutes} minutes. Prioritized to maximize retention within your ${
                  data.budgetMinutes
                }-minute daily review budget.`
              : data.actionableDue
              ? "No supported activity fits this short budget. Choose a longer individual review below when you have time."
              : data.totalDue
              ? "These items are scheduled in your review queue. Their schedules and history are preserved."
              : data.hasLearned
              ? "No spaced retention items are due today. Keep advancing your learning plan or solving practice problems; your next review will appear as intervals mature."
              : "Complete a learning module or practice problem. Its scheduled follow-up check will automatically appear here."}
          </p>

          {/* Action Row */}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            {data.activeSession ? (
              <Link className={reviewButton} href={`/revision/run/${data.activeSession.id}`}>
                <span>Resume saved review</span>
                <ArrowRight className="size-4" />
              </Link>
            ) : data.selected.length ? (
              <button className={reviewButton} disabled={pending} onClick={() => void start()}>
                <span>{pending ? "Preparing session…" : `Start review session (~${data.estimatedMinutes} min)`}</span>
                <ArrowRight className="size-4" />
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Link className={reviewButton} href="/practice">
                  <span>Practice New Problems</span>
                  <ArrowRight className="size-4" />
                </Link>
                <Link className={reviewSecondary} href="/learn">
                  <span>Continue Learning</span>
                </Link>
              </div>
            )}

            {!data.activeSession && data.selected.length > 1 && data.selected.some((c) => c.minutes <= 5) && (
              <button
                className={reviewSecondary}
                disabled={pending}
                onClick={() => void start(undefined, 5)}
              >
                <Clock3 className="size-4 text-(--accent-lime)" />
                <span>Have 5 minutes?</span>
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </section>

      {/* 3. Session Preview ("In this session") */}
      {!data.activeSession && data.selected.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-(--text-primary)">In this session</h2>
              <p className="text-xs text-(--text-muted) mt-0.5">
                {data.selected.length} items prioritized for today · {data.estimatedMinutes} min total
              </p>
            </div>
          </div>
          <ol className="space-y-3">
            {data.selected.map((item) => (
              <ReviewCardItem key={item.id} item={item} start={(id) => void start(id)} pending={pending} />
            ))}
          </ol>
        </section>
      )}

      {/* 4. Queue Metrics Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-4 text-xs text-(--text-secondary)">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-1.5 font-medium">
            <span className="size-2 rounded-full bg-(--accent-lime)" />
            {data.totalDue} total reviews due
          </span>
          <span className="flex items-center gap-1.5 font-medium">
            <span className="size-2 rounded-full bg-cyan-400" />
            {data.selectedCount} ready today
          </span>
          {data.awaitingContent > 0 && (
            <span className="flex items-center gap-1.5 text-amber-300 font-medium">
              <span className="size-2 rounded-full bg-amber-400" />
              {data.awaitingContent} awaiting content
            </span>
          )}
        </div>
        <span className="text-[11px] text-(--text-muted)">
          SM-2 interval scheduling · Timezone: {data.timezone}
        </span>
      </div>

      {/* 5. Remaining Backlog */}
      {(backlog.length > 0 || data.activeSession) && (
        <details className="group rounded-2xl border border-(--border-subtle) bg-(--bg-surface) transition-colors">
          <summary className="flex cursor-pointer items-center justify-between p-5 text-sm font-bold text-(--text-primary)">
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-(--accent-lime)" />
              <span>
                Remaining reviews ({data.activeSession ? data.totalDue : data.remainingCount} items)
              </span>
            </div>
            <span className="text-xs text-(--text-muted) group-open:rotate-180 transition-transform">
              ▼
            </span>
          </summary>
          <div className="border-t border-(--border-subtle) p-5 pt-3">
            <ul className="space-y-3">
              {(data.activeSession ? backlogItems : backlog).map((item) => (
                <ReviewCardItem key={item.id} item={item} start={(id) => void start(id)} pending={pending} />
              ))}
            </ul>
            {backlogCursor && (
              <button
                className={reviewSecondary + " mt-4 w-full justify-center"}
                disabled={backlogBusy}
                onClick={() => void moreBacklog()}
              >
                {backlogBusy ? "Loading more…" : "Load more reviews"}
              </button>
            )}
          </div>
        </details>
      )}

      {/* 6. Next Scheduled Reviews */}
      {data.next && (
        <section className="flex items-start gap-4 rounded-xl border border-(--border-subtle) bg-(--bg-surface) p-5">
          <div className="p-2.5 rounded-xl border border-(--accent-lime)/20 bg-(--accent-lime)/10 text-(--accent-lime) shrink-0">
            <Calendar className="size-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-(--accent-lime)">
              Next scheduled review · {date(data.next.dueAt)}
            </span>
            <h3 className="mt-1 text-sm font-bold text-(--text-primary) truncate">
              {data.next.title}
            </h3>
            <p className="mt-0.5 text-xs text-(--text-muted)">
              This item will appear in your review queue on its next scheduled interval.
            </p>
          </div>
        </section>
      )}

      {/* 7. History Drawer / Accordion */}
      {historyOpen && (
        <section aria-label="Review history" className="rounded-2xl border border-(--border-subtle) bg-(--bg-surface) p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-(--border-subtle) pb-4">
            <div>
              <h2 className="text-lg font-bold text-(--text-primary) flex items-center gap-2">
                <History className="size-5 text-(--accent-lime)" />
                <span>Completed Review History</span>
              </h2>
              <p className="mt-1 text-xs text-(--text-secondary)">
                Historical spaced repetition records verifying recall grades, assistance used, and SM-2 interval progression.
              </p>
            </div>
          </div>

          {historyLoading && (
            <div className="py-8 text-center text-xs text-(--text-muted) space-y-2">
              <RotateCcw className="size-5 mx-auto animate-spin text-(--accent-lime)" />
              <p>Loading completed review history…</p>
            </div>
          )}

          {historyError && (
            <div role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
              {historyError}{" "}
              <button className="underline font-semibold ml-2" onClick={() => void loadHistory()}>
                Retry
              </button>
            </div>
          )}

          {history && history.items.length === 0 && (
            <div className="py-10 text-center text-xs text-(--text-muted) space-y-2">
              <Check className="size-6 mx-auto text-(--accent-lime)" />
              <p>No completed reviews recorded yet. Complete your first session to build retention logs.</p>
            </div>
          )}

          {history && history.items.length > 0 && (
            <div className="space-y-3 divide-y divide-(--border-subtle)/50">
              {history.items.map((h) => {
                const badge = getGradeBadge(h.grade);
                return (
                  <article key={h.id} className="pt-4 first:pt-0 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-(--text-primary) truncate">
                            {h.title}
                          </h4>
                          <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-(--bg-app) text-(--text-muted) border border-(--border-subtle)">
                            {h.entityType}
                          </span>
                        </div>
                        <p className="text-xs text-(--text-muted) mt-0.5">
                          Reviewed {date(h.reviewedAt)} ·{" "}
                          {h.assisted ? (
                            <span className="text-amber-400 font-medium">Completed with help</span>
                          ) : h.grade >= 3 ? (
                            <span className="text-emerald-400 font-medium">Recalled without help</span>
                          ) : (
                            <span className="text-rose-400 font-medium">Needs reinforcement</span>
                          )}
                          {" · "}
                          {h.evaluation === "rubric"
                            ? "Rubric evaluated"
                            : h.evaluation === "self_assessed"
                            ? "Self-assessed"
                            : "Legacy log"}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-2">
                        <span className={`text-xs font-bold px-2 py-0.5 rounded border ${badge.color}`}>
                          {badge.label.split(" · ")[0]}
                        </span>
                        <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded">
                          +{h.nextIntervalDays}d interval
                        </span>
                      </div>
                    </div>

                    {h.response && (
                      <details className="rounded-xl border border-(--border-subtle)/70 bg-(--bg-app) p-3 text-xs">
                        <summary className="cursor-pointer font-semibold text-(--text-secondary) hover:text-(--text-primary)">
                          View saved attempt & reference
                        </summary>
                        <div className="mt-3 space-y-3 pt-2 border-t border-(--border-subtle)/50">
                          {h.question && (
                            <div>
                              <p className="text-[11px] font-bold text-(--text-muted) uppercase">Question / Task:</p>
                              <p className="mt-1 font-medium text-(--text-primary)">{h.question}</p>
                            </div>
                          )}
                          <div>
                            <p className="text-[11px] font-bold text-(--text-muted) uppercase">Your Original Response:</p>
                            <p className="mt-1 whitespace-pre-wrap rounded-lg bg-(--bg-surface) p-3 text-(--text-secondary)">
                              {h.response}
                            </p>
                          </div>
                          {h.explanation && (
                            <div>
                              <p className="text-[11px] font-bold text-(--text-muted) uppercase">Reference Explanation:</p>
                              <p className="mt-1 text-(--text-secondary) leading-relaxed">
                                {h.explanation}
                              </p>
                            </div>
                          )}
                          {h.retry && (
                            <div>
                              <p className="text-[11px] font-bold text-cyan-300 uppercase">Learning Retry Saved:</p>
                              <p className="mt-1 whitespace-pre-wrap rounded-lg bg-cyan-950/20 border border-cyan-500/20 p-2.5 text-cyan-100">
                                {h.retry}
                              </p>
                            </div>
                          )}
                        </div>
                      </details>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {history?.nextCursor && (
            <button
              className={reviewSecondary + " w-full justify-center"}
              disabled={historyLoading}
              onClick={() => void loadHistory(true)}
            >
              {historyLoading ? "Loading…" : "Load older history"}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
