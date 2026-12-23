import { cache } from "react";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import { UserModel } from "@/features/identity/models/user.model";
import { TopicModel, PatternModel, MissionModel, ProblemModel } from "@/features/content/models/content.model";
import { RevisionQueueModel, RevisionHistoryModel } from "@/features/intelligence/models/intelligence.model";
import { PlanModel } from "@/features/intelligence/models/plan.model";
import { PlanDayModel } from "@/features/intelligence/models/plan-day.model";
import { PlanTaskModel } from "@/features/intelligence/models/plan-task.model";
import { resolveCurrentPlanDay } from "@/features/intelligence/services/plan-content-resolver";
import { ReviewSessionModel } from "../models/review-session.model";
import { mappedPrompt, synthesizeReviewPrompt } from "../content/review-prompts";
import { CheckpointItemModel } from "@/features/intelligence/models/checkpoint-item.model";
import { ProblemAttemptModel } from "@/features/learning/models/learning.model";
import { MistakeRepairModel } from "@/features/intelligence/models/mistake-repair.model";
import { reviewDueFilter, selectReviewBatch } from "./review-policy";
import type { ReviewCandidate, ReviewOverview, ReviewPrompt } from "../types";

type Doc = Record<string, any>;
export async function reviewSourceAvailable(q: Doc | null) {
  if (!q || q.state === "retired") return false;
  const model = { topic: TopicModel, pattern: PatternModel, mission: MissionModel, problem: ProblemModel }[q.entityType as "topic"];
  return Boolean(model && await model.exists({ _id: q.entityId, isPublished: true }));
}
export async function reviewIdentity(userId: string) {
  await connectToDatabase();
  if (!Types.ObjectId.isValid(userId)) throw new Error("NOT_FOUND");
  const user = await UserModel.findById(userId).select("learningEpoch timezone").lean();
  if (!user) throw new Error("NOT_FOUND");
  let timezone = user.timezone || "Asia/Kolkata";
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date()); } catch { timezone = "Asia/Kolkata"; }
  return { uid: new Types.ObjectId(userId), epoch: user.learningEpoch ?? 1, timezone };
}

/** Batched source resolution; deliberately excludes unpublished or deleted sources. */
export async function resolveReviewSources(queues: Doc[]) {
  const queuesBySource = new Map(queues.map(q => [`${q.entityType}:${q.entityId}`, q]));
  const ids = (type: string) => queues.filter(q => q.entityType === type).map(q => q.entityId);
  const [topics, patterns, missions, problems] = await Promise.all([
    TopicModel.find({ _id: { $in: ids("topic") }, isPublished: true }).lean(),
    PatternModel.find({ _id: { $in: ids("pattern") }, isPublished: true }).lean(),
    MissionModel.find({ _id: { $in: ids("mission") }, isPublished: true }).lean(),
    ProblemModel.find({ _id: { $in: ids("problem") }, isPublished: true }).lean(),
  ]);
  const linkedPatterns = await PatternModel.find({ _id: { $in: missions.map((m: Doc) => m.patternId).filter(Boolean) }, isPublished: true }).lean();
  const patternMap = new Map<string, Doc>(linkedPatterns.map((p: Doc) => [String(p._id), p]));

  // Preload topics for referenced relations to attribute genuine topicSlug and topicId
  const allTopicIds = new Set<string>();
  for (const t of topics as Doc[]) allTopicIds.add(String(t._id));
  for (const p of patterns as Doc[]) if (p.topicId) allTopicIds.add(String(p.topicId));
  for (const m of missions as Doc[]) if (m.topicId) allTopicIds.add(String(m.topicId));
  for (const pr of problems as Doc[]) {
    if (Array.isArray(pr.topicIds)) {
      for (const tid of pr.topicIds) if (tid) allTopicIds.add(String(tid));
    }
  }
  const fetchedTopics = allTopicIds.size
    ? (await TopicModel.find({ _id: { $in: [...allTopicIds] }, isPublished: true }).select("_id slug name").lean() as Doc[])
    : [];
  const topicIdMap = new Map<string, Doc>(fetchedTopics.map(t => [String(t._id), t]));

  const map = new Map<string, { source: Doc; prompt: ReviewPrompt | null; topicId?: string }>();
  for (const [type, docs] of [["topic", topics], ["pattern", patterns], ["mission", missions], ["problem", problems]] as const) {
    for (const source of docs as Doc[]) {
      const q = queuesBySource.get(`${type}:${source._id}`);
      const linked = type === "mission" ? patternMap.get(String(source.patternId)) : null;

      let topicSlug = "";
      let topicId: string | undefined = undefined;
      if (type === "topic") {
        topicSlug = source.slug;
        topicId = String(source._id);
      } else if (type === "pattern" || type === "mission") {
        const tDoc = source.topicId ? topicIdMap.get(String(source.topicId)) : null;
        topicSlug = tDoc?.slug || "";
        topicId = source.topicId ? String(source.topicId) : undefined;
      } else if (type === "problem") {
        const firstTid = Array.isArray(source.topicIds) && source.topicIds.length ? String(source.topicIds[0]) : undefined;
        const tDoc = firstTid ? topicIdMap.get(firstTid) : null;
        topicSlug = tDoc?.slug || "";
        topicId = firstTid;
      }

      // 1. Check curated authored prompts, 2. Check linked pattern prompt, 3. Synthesize universal prompt from source
      let prompt = mappedPrompt(type, source.slug, q?.objectiveKey) ?? (linked ? mappedPrompt("pattern", linked.slug) : null);
      if (!prompt) {
        prompt = synthesizeReviewPrompt(type, source, topicSlug);
      }
      map.set(`${type}:${source._id}`, { source, prompt, topicId });
    }
  }
  const promptTopics = await TopicModel.find({ slug: { $in: [...new Set([...map.values()].flatMap(v => v.prompt ? [v.prompt.topicSlug] : []))] }, isPublished: true }).select("slug").lean();
  const topicMap = new Map<string, string>(promptTopics.map((t: Doc) => [t.slug, String(t._id)]));
  for (const v of map.values()) {
    if (v.source.topicIds && v.prompt) {
      const id = topicMap.get(v.prompt.topicSlug);
      v.topicId = id && v.source.topicIds.some((t: unknown) => String(t) === id) ? id : undefined;
    }
  }
  const checkpointKeys = queues.flatMap(q => q.objectiveKey?.startsWith("checkpoint:") ? [q.objectiveKey.slice(11)] : []);
  if (checkpointKeys.length) {
    const checkpoints = await CheckpointItemModel.find({ itemKey: { $in: checkpointKeys }, isPublished: true, reviewStatus: { $in: ["approved", "reviewed"] } }).sort({ version: -1 }).lean();
    for (const q of queues) {
      const c = checkpoints.find((c: Doc) => `checkpoint:${c.itemKey}` === q.objectiveKey);
      const value = map.get(`${q.entityType}:${q.entityId}`);
      if (!c || !value) continue;
      const topic = await TopicModel.findOne({ slug: c.topicSlug, isPublished: true }).select("_id").lean();
      if (!topic || (value.topicId !== String(topic._id) && !value.source.topicIds?.some((t: unknown) => String(t) === String(topic._id)))) continue;
      const correct = c.evaluationRubric.options?.filter((o: Doc) => o.isCorrect);
      if (correct?.length !== 1 || !c.evaluationRubric.referenceAnswer) continue;
      value.prompt = { key: q.objectiveKey, version: 1, contentVersion: c.version, capability: c.capability, objective: c.capability.replaceAll("_", " "), topicSlug: c.topicSlug,
        activity: c.itemType === "variant_transfer" ? "changed_constraints" : "concept_recall", evidenceType: c.evidenceType,
        minutes: c.expectedDurationMinutes, question: c.prompt, hint: "Use the constraints and state the invariant before choosing an answer.",
        options: c.evaluationRubric.options.map((o: Doc) => ({ key: o.key, text: o.text })), correctOption: correct[0].key,
        explanation: c.evaluationRubric.referenceAnswer, criteria: c.evaluationRubric.keyPoints || [], source: `Checkpoint ${c.itemKey} · ${c.version}`, provenance: c.provenance };
      value.topicId = String(topic._id);
    }
  }
  return map;
}

export function getReviewOverview(userId: string, budgetOverride?: number, now?: Date, fullBacklog = false): Promise<ReviewOverview> {
  return cachedOverview(userId, budgetOverride, now, fullBacklog);
}
// React cache is request-scoped, so Home and intelligence share reads without cross-request stale learner state.
const cachedOverview = cache(async (userId: string, budgetOverride: number | undefined, at: Date | undefined, fullBacklog: boolean): Promise<ReviewOverview> => {
  const now = at ?? new Date();
  const { uid, epoch, timezone } = await reviewIdentity(userId);
  const [queues, plan, active, upcomingRows, historyCount] = await Promise.all([
    RevisionQueueModel.find(reviewDueFilter(uid, now)).sort({ dueAt: 1, _id: 1 }).lean(),
    PlanModel.findOne({ userId: uid, status: "active" }).sort({ updatedAt: -1 }).lean(),
    ReviewSessionModel.findOne({ userId: uid, learningEpoch: epoch, open: true }).lean(),
    RevisionQueueModel.aggregate([{ $match: { userId: uid, state: { $in: ["due", "scheduled", "snoozed"] }, $or: [{ dueAt: { $gt: now } }, { snoozedUntil: { $gt: now } }] } },
      { $addFields: { effectiveDue: { $cond: [{ $gt: ["$snoozedUntil", "$dueAt"] }, "$snoozedUntil", "$dueAt"] } } }, { $sort: { effectiveDue: 1, _id: 1 } }, { $limit: 1 }]),
    RevisionHistoryModel.countDocuments({ userId: uid, learningEpoch: epoch }),
  ]);
  const upcoming = upcomingRows[0];
  const [sources, history, days, planTasks, attempts, repairs] = await Promise.all([
    resolveReviewSources(queues as Doc[]),
    RevisionHistoryModel.aggregate([{ $match: { userId: uid, learningEpoch: epoch, queueId: { $in: queues.map((q: Doc) => q._id) } } },
      { $sort: { reviewedAt: -1, _id: -1 } }, { $group: { _id: "$queueId", latest: { $first: "$$ROOT" } } }]),
    plan ? PlanDayModel.find({ planId: plan._id }).sort({ dayIndex: 1 }).lean() : [],
    plan ? PlanTaskModel.find({ planId: plan._id, entityType: "revision", status: { $in: ["pending", "in_progress"] } }).lean() : [],
    ProblemAttemptModel.aggregate([{ $match: { userId: uid, learningEpoch: epoch, problemId: { $in: queues.filter((q: Doc) => q.entityType === "problem").map((q: Doc) => q.entityId) } } },
      { $sort: { createdAt: -1, _id: -1 } }, { $group: { _id: "$problemId", latest: { $first: "$$ROOT" } } }]),
    MistakeRepairModel.find({ userId: uid, learningEpoch: epoch, status: { $in: ["pending", "activity_completed", "further_evidence_needed"] } }).lean(),
  ]);
  const day = plan ? resolveCurrentPlanDay(plan, days, now, plan.timezone) : null;
  const today = planTasks.filter((t: Doc) => String(t.planDayId) === String(day?._id));
  const allocated = today.reduce((sum: number, t: Doc) => sum + t.estimatedMinutes, 0);
  const budgetMinutes = Math.max(1, Math.min(60, budgetOverride ?? (allocated || 12)));
  const histories = new Map<string, Doc>(history.map((h: Doc) => [String(h._id), h.latest]));
  const previousAttempts = new Map<string, Doc>(attempts.map((a: Doc) => [String(a._id), a.latest]));
  const backlog: ReviewCandidate[] = queues.map((q: Doc) => {
    const resolved = sources.get(`${q.entityType}:${q.entityId}`), prompt = resolved?.prompt;
    const task = today.find((t: Doc) => String(t.entityId) === String(q.entityId) || String(t.entityId) === String(q._id));
    const last = histories.get(String(q._id));
    const recordedRepair = prompt?.capability ? repairs.find((r: Doc) => r.capability === prompt.capability && r.topicSlug === prompt.topicSlug) : null;
    const prior = previousAttempts.get(String(q.entityId));
    const guidedPractice = Boolean(!last && prior && (prior.hintsUsed > 0 || prior.editorialViewed || prior.aiAssisted));
    const repair = Boolean(last && (last.grade < 3 || last.evidence?.assisted)) || guidedPractice || Boolean(recordedRepair);
    return { id: String(q._id), entityId: String(q.entityId), entityType: q.entityType,
      sourceTitle: resolved?.source.name || resolved?.source.title || "Unavailable source", sourceSlug: resolved?.source.slug || "",
      title: prompt?.options && prompt.activity === "pattern_identification" ? "Choose an approach from the constraints" : prompt?.objective || (resolved?.source.name ? `Review ${resolved.source.name}` : resolved?.source.title ? `Review ${resolved.source.title}` : "Review content awaiting a reference task"),
      objectiveKey: prompt?.key, topicSlug: prompt?.topicSlug || "", topicId: resolved?.topicId,
      activity: prompt?.activity, minutes: prompt?.minutes || 3, dueAt: q.dueAt.toISOString(), intervalDays: q.intervalDays,
      priority: q.priority, repair, required: Boolean(task?.required), planTaskId: task ? String(task._id) : undefined,
      repairId: recordedRepair?.repairId,
      available: Boolean(prompt), reason: !prompt ? "No supported review prompt is available yet; your schedule is preserved." : task ? "Part of your current study plan" : recordedRepair ? "Follow-up for a recorded difficulty in this skill" : guidedPractice ? "Your previous problem attempt used guidance" : repair ? "Follow-up after difficulty in your last review" : "Scheduled review is due" };
  });
  const batch = selectReviewBatch(backlog, budgetMinutes, now);
  if (active) {
    batch.selected = active.items.filter((i: Doc) => i.state === "pending").flatMap((i: Doc) => {
      const c = backlog.find(c => c.id === String(i.queueId));
      return c ? [{ ...c, title: i.title, reason: i.reason, minutes: i.minutes }] : [];
    });
    batch.minutes = active.items.filter((i: Doc) => i.state === "pending").reduce((n: number, i: Doc) => n + i.minutes, 0);
  }
  const actionableDue = backlog.filter(c => c.available).length;
  let next: ReviewOverview["next"] = null;
  if (upcoming) {
    const source = (await resolveReviewSources([upcoming])).get(`${upcoming.entityType}:${upcoming.entityId}`);
    next = { title: source?.prompt?.objective || source?.source.name || source?.source.title || "Scheduled review", dueAt: (upcoming.effectiveDue || upcoming.dueAt).toISOString() };
  }
  return { totalDue: queues.length, actionableDue, awaitingContent: queues.length - actionableDue,
    selectedCount: active ? active.items.filter((i: Doc) => i.state === "pending").length : batch.selected.length,
    remainingCount: Math.max(0, queues.length - batch.selected.length), budgetMinutes, estimatedMinutes: batch.minutes,
    selected: batch.selected, backlog: fullBacklog ? backlog : backlog.slice(0, 40), backlogCursor: !fullBacklog && backlog.length > 40 ? backlog[39].id : null, next, timezone,
    activeSession: active ? { id: String(active._id), completed: active.items.filter((i: Doc) => i.state === "completed").length, total: active.items.length } : null,
    hasLearned: queues.length > 0 || Boolean(upcoming) || historyCount > 0 };
});
