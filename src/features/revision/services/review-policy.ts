import type { ReviewCandidate } from "../types";

export function reviewDueFilter(userId: unknown, now = new Date()) {
  return { userId, state: { $in: ["due", "scheduled", "snoozed"] }, dueAt: { $lte: now },
    $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }] };
}

export function selectReviewBatch(candidates: ReviewCandidate[], budget: number, now = new Date()) {
  const lateness = (c: ReviewCandidate) => Math.max(0, (now.getTime() - new Date(c.dueAt).getTime()) / 86400000) / Math.max(1, c.intervalDays);
  const remaining = candidates.filter(c => c.available).sort((a, b) =>
    Number(b.required) - Number(a.required) ||
    // Aging eventually overtakes a recent repair so older topics cannot starve.
    (lateness(b) + (b.repair ? 3 : 0)) - (lateness(a) + (a.repair ? 3 : 0)) ||
    b.priority - a.priority || a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id));
  const selected: ReviewCandidate[] = [], objectives = new Set<string>();
  let minutes = 0;
  while (remaining.length) {
    const fits = remaining.filter(c => minutes + c.minutes <= budget && !objectives.has(c.objectiveKey!));
    if (!fits.length) break;
    const fresh = fits.find(c => !selected.some(s => s.topicSlug === c.topicSlug));
    const choice = selected.length && !fits[0].required ? fresh ?? fits[0] : fits[0];
    selected.push(choice); minutes += choice.minutes; objectives.add(choice.objectiveKey!);
    remaining.splice(remaining.indexOf(choice), 1);
  }
  return { selected, minutes };
}

export function evaluateReview(prompt: { correctOption?: string }, response: string, dontRemember: boolean, rating?: number) {
  if (dontRemember) return { grade: 0, evaluation: "self_assessed" as const };
  if (prompt.correctOption) return { grade: response === prompt.correctOption ? 4 : 1, evaluation: "rubric" as const };
  if (![1, 3, 4, 5].includes(rating ?? -1)) throw new Error("Choose a recall rating after comparing your answer.");
  return { grade: rating!, evaluation: "self_assessed" as const };
}
