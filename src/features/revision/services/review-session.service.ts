import mongoose, { Types } from "mongoose";
import { ReviewSessionModel } from "../models/review-session.model";
import { ReviewEvidenceModel } from "@/features/learning/models/review-evidence.model";
import { RevisionQueueModel } from "@/features/intelligence/models/intelligence.model";
import { getReviewOverview, resolveReviewSources, reviewIdentity, reviewSourceAvailable } from "./review-selection.service";
import { evaluateReview, reviewDueFilter } from "./review-policy";
import { executeReviewSubmission } from "@/features/learning/services/learning-command.service";
type Doc = Record<string, any>;
import type { ReviewPrompt, ReviewSessionDTO } from "../types";

function conflict(message = "This session changed in another tab. Reload to continue."): never { throw Object.assign(new Error(message), { status: 409 }); }
async function ownedSession(userId: string, id: string) {
  const identity = await reviewIdentity(userId);
  if (!Types.ObjectId.isValid(id)) throw Object.assign(new Error("Session not found"), { status: 404 });
  const session = await ReviewSessionModel.findOne({ _id: id, userId: identity.uid, learningEpoch: identity.epoch });
  if (!session) throw Object.assign(new Error("Session not found"), { status: 404 });
  return { session, ...identity };
}

export async function startReviewSession(userId: string, budget?: number, onlyQueueId?: string) {
  const { uid, epoch } = await reviewIdentity(userId);
  const existing = await ReviewSessionModel.findOne({ userId: uid, learningEpoch: epoch, open: true });
  if (existing) return String(existing._id);
  const overview = await getReviewOverview(userId, budget, new Date(), true);
  if (onlyQueueId && !Types.ObjectId.isValid(onlyQueueId)) throw new Error("Invalid review link");
  let selected = onlyQueueId ? overview.backlog.filter(c => c.id === onlyQueueId && c.available) : overview.selected;
  if (!selected.length && onlyQueueId) {
    const qDoc = await RevisionQueueModel.findOne({ _id: new Types.ObjectId(onlyQueueId), userId: uid, state: { $ne: "retired" } }).lean() as Doc | null;
    if (qDoc) {
      const sources = await resolveReviewSources([qDoc]);
      const resolved = sources.get(`${qDoc.entityType}:${qDoc.entityId}`);
      if (resolved?.prompt) {
        selected = [{
          id: String(qDoc._id),
          entityId: String(qDoc.entityId),
          entityType: qDoc.entityType,
          sourceTitle: resolved.source.name || resolved.source.title || "Review",
          sourceSlug: resolved.source.slug || "",
          title: resolved.prompt.objective || (resolved.source.name ? `Review ${resolved.source.name}` : `Review ${resolved.source.title}`),
          objectiveKey: resolved.prompt.key,
          topicSlug: resolved.prompt.topicSlug || "",
          topicId: resolved.topicId,
          activity: resolved.prompt.activity,
          minutes: resolved.prompt.minutes || 3,
          dueAt: qDoc.dueAt.toISOString(),
          intervalDays: qDoc.intervalDays,
          priority: qDoc.priority,
          repair: false,
          required: false,
          available: true,
          reason: "Targeted review session",
        }];
      }
    }
  }
  if (!selected.length) throw new Error(overview.actionableDue ? "No available review fits this time budget." : "No supported reviews are due. Your pending schedule is preserved.");
  const sessionId = new Types.ObjectId();
  const tx = await mongoose.startSession();
  try {
    await tx.withTransaction(async () => {
      const queueQuery = onlyQueueId
        ? { userId: uid, state: { $ne: "retired" }, _id: { $in: selected.map(c => c.id) } }
        : { ...reviewDueFilter(uid), _id: { $in: selected.map(c => c.id) } };
      const queues = await RevisionQueueModel.find(queueQuery).session(tx).lean();
      if (queues.length !== selected.length) conflict("The queue changed. Refresh your review recommendation.");
      const sources = await resolveReviewSources(queues);
      const items = [];
      for (const c of selected) {
        const q = queues.find((q: Doc) => String(q._id) === c.id)!;
        const source = sources.get(`${q.entityType}:${q.entityId}`);
        if (!source?.prompt) conflict("This review content is no longer available.");
        // A committed attempt from an interrupted legacy player is preserved, never replaced.
        const opportunityKey = `${q._id}:${q.dueAt.toISOString()}`;
        const prior = await ReviewEvidenceModel.findOne({ userId: uid, queueId: q._id, learningEpoch: epoch, opportunityKey, submittedAt: null }).session(tx);
        const latestEvidence = prior ? null : await ReviewEvidenceModel.findOne({ userId: uid, queueId: q._id, learningEpoch: epoch }).sort({ cycle: -1 }).session(tx);
        const legacy = Boolean(latestEvidence?.committedAt && !latestEvidence.submittedAt && !latestEvidence.opportunityKey && latestEvidence.cycle === (q.version ?? 1));
        const evidence = prior ?? (legacy ? latestEvidence! : new ReviewEvidenceModel({ userId: uid, queueId: q._id, learningEpoch: epoch, cycle: latestEvidence ? latestEvidence.cycle + 1 : q.version ?? 1 }));
        if (!evidence.prompt) evidence.prompt = legacy ? { ...source.prompt, objective: "Finish your saved legacy review", activity: "concept_recall", evidenceType: "retention",
          question: "This response was committed before the new review experience. Compare it with the source reference; its outcome remains legacy self-reported evidence.",
          options: undefined, correctOption: undefined, explanation: source.source.description || source.prompt.explanation,
          criteria: ["Assess your original response without replacing it"], provenance: "Legacy saved attempt" } : source.prompt;
        evidence.set({ sessionId, opportunityKey, queueVersion: q.version,
          legacy: legacy || evidence.legacy, dontRemember: legacy ? evidence.answer === "no" : evidence.dontRemember,
          sourceSlug: source.source.slug, topicId: c.topicId || null, planTaskId: c.planTaskId || null, repairId: c.repairId || null, lastHeartbeatAt: null });
        await evidence.save({ session: tx });
        items.push({ queueId: q._id, evidenceId: evidence._id, title: c.title, reason: c.reason, minutes: c.minutes });
      }
      await ReviewSessionModel.create([{ _id: sessionId, userId: uid, learningEpoch: epoch, budgetMinutes: budget ?? overview.budgetMinutes, items }], { session: tx });
    });
    return String(sessionId);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const resumed = await ReviewSessionModel.findOne({ userId: uid, learningEpoch: epoch, open: true });
      if (resumed) return String(resumed._id);
    }
    throw error;
  } finally { await tx.endSession(); }
}

export async function readReviewSession(userId: string, id: string): Promise<ReviewSessionDTO> {
  const { session, uid, epoch } = await ownedSession(userId, id);
  const current = session.items.find((i: Doc) => i.state === "pending");
  const e = current ? await ReviewEvidenceModel.findOne({ _id: current.evidenceId, userId: uid, learningEpoch: epoch }) : null;
  const p = e?.prompt as ReviewPrompt | undefined;
  const queue = e ? await RevisionQueueModel.findById(e.queueId).lean() : null;
  const unavailable = e ? !await reviewSourceAvailable(queue) : false;
  // Explicit DTO: no reference answer, correct option, hint, or source title before commitment.
  return { id, status: session.status!, version: session.version!, budgetMinutes: session.budgetMinutes,
    items: session.items.map((i: Doc) => ({ id: String(i.evidenceId), queueId: String(i.queueId), title: i.title!, reason: i.reason!, minutes: i.minutes!, state: i.state!, result: i.result })),
    current: e && p ? { id: String(e._id), queueId: String(e.queueId), draft: e.draft!, draftVersion: e.draftVersion!,
      committed: Boolean(e.committedAt), response: e.recallText, dontRemember: e.dontRemember!, assisted: e.preAnswerHelp, unavailable,
      help: e.hints.length ? p.hint : null, retry: e.retryText!,
      prompt: { title: p.options && p.activity === "pattern_identification" ? "Choose an approach from the constraints" : p.objective, question: p.question, activity: p.activity, minutes: p.minutes, options: p.options },
      feedback: e.committedAt ? { explanation: p.explanation, criteria: p.criteria, correct: p.correctOption ? !e.dontRemember && e.recallText === p.correctOption : null,
        correctOption: p.correctOption, evaluation: p.correctOption ? "rubric" : "self_assessed", source: p.source,
        sourceType: queue?.entityType || "topic", sourceSlug: e.sourceSlug! } : null } : null };
}

export type SessionAction = { action: "draft" | "commit" | "hint" | "retry" | "finalize" | "skip" | "pause" | "resume" | "end" | "heartbeat";
  attemptId?: string; response?: string; dontRemember?: boolean; rating?: number; version?: number };

export async function actOnReviewSession(userId: string, id: string, input: SessionAction) {
  const { session, uid, epoch } = await ownedSession(userId, id);
  if (["pause", "resume", "end"].includes(input.action)) {
    if (!session.open) return readReviewSession(userId, id);
    if (input.action === "end") {
      const committed = await ReviewEvidenceModel.exists({ sessionId: session._id, submittedAt: null, committedAt: { $ne: null } });
      if (committed) conflict("Save the outcome of your committed answer before ending the session.");
    }
    await ReviewSessionModel.updateOne({ _id: id, version: session.version, open: true }, { $set: { status: input.action === "end" ? "ended" : input.action === "pause" ? "paused" : "active", open: input.action !== "end" }, $inc: { version: 1 } });
    await ReviewEvidenceModel.updateMany({ sessionId: session._id, submittedAt: null }, { $set: { lastHeartbeatAt: null } });
    return readReviewSession(userId, id);
  }
  const item = session.items.find((i: Doc) => String(i.evidenceId) === input.attemptId);
  if (!item) throw new Error("Attempt does not belong to this session");
  const e = await ReviewEvidenceModel.findOne({ _id: item.evidenceId, userId: uid, learningEpoch: epoch });
  if (!e) throw new Error("Attempt unavailable");
  if (e.submittedAt || item.state === "completed") return readReviewSession(userId, id);
  if (!session.open || session.status !== "active" || session.items.find((i: Doc) => i.state === "pending")?.evidenceId.toString() !== String(e._id)) conflict();
  const p = e.prompt as ReviewPrompt;
  if (!p) throw new Error("Review reference unavailable");
  const queue = await RevisionQueueModel.findById(e.queueId).lean();
  const unavailable = !await reviewSourceAvailable(queue);
  if (unavailable && !["skip", "heartbeat"].includes(input.action)) conflict("This source is unavailable. Leave this activity; your saved evidence will be preserved.");
  const now = new Date();
  const mutate = async (write: (tx: mongoose.ClientSession) => Promise<void>) => {
    const tx = await mongoose.startSession();
    try { await tx.withTransaction(async () => {
      const claimed = await ReviewSessionModel.updateOne({ _id: session._id, version: session.version, open: true, status: "active" }, { $inc: { version: 1 } }, { session: tx });
      if (!claimed.modifiedCount) conflict();
      await write(tx);
    }); } finally { await tx.endSession(); }
  };
  if (input.action === "heartbeat") {
    const seconds = e.lastHeartbeatAt ? Math.min(20, Math.max(0, Math.floor((now.getTime() - e.lastHeartbeatAt.getTime()) / 1000))) : 0;
    await ReviewEvidenceModel.updateOne({ _id: e._id, submittedAt: null, lastHeartbeatAt: e.lastHeartbeatAt ?? null }, { $inc: { activeSeconds: seconds }, $set: { lastHeartbeatAt: now } });
  } else if (input.action === "draft") {
    await mutate(async tx => {
      const updated = await ReviewEvidenceModel.updateOne({ _id: e._id, committedAt: null, draftVersion: input.version }, { $set: { draft: input.response ?? "" }, $inc: { draftVersion: 1 } }, { session: tx });
      if (!updated.modifiedCount) conflict();
    });
  } else if (input.action === "commit") {
    const response = (input.response ?? "").trim();
    if (!input.dontRemember && (p.options ? !p.options.some(o => o.key === response) : response.length < 10)) throw new Error("Enter your reasoning, select an answer, or choose ‘I don’t remember’.");
    // The first committed answer wins; return it on a duplicate commit.
    await mutate(async tx => { await ReviewEvidenceModel.updateOne({ _id: e._id, committedAt: null }, { $set: { recallText: response, draft: response, dontRemember: Boolean(input.dontRemember),
      committedAt: now, feedbackViewedAt: now, answer: input.dontRemember ? "no" : null }, $inc: { draftVersion: 1 } }, { session: tx }); });
  } else if (input.action === "hint") {
    // Serialize this update with commitment before returning the hint. If commitment won, it is feedback.
    await mutate(async tx => {
      await ReviewEvidenceModel.updateOne({ _id: e._id, committedAt: null }, { $set: { preAnswerHelp: true }, $addToSet: { hints: 1 } }, { session: tx });
      await ReviewEvidenceModel.updateOne({ _id: e._id }, { $addToSet: { hints: 1 } }, { session: tx });
    });
  } else if (input.action === "retry") {
    if (!e.committedAt) throw new Error("Commit the original answer first");
    await mutate(async tx => { await ReviewEvidenceModel.updateOne({ _id: e._id, submittedAt: null }, { $set: { retryText: input.response ?? "" } }, { session: tx }); });
  } else if (input.action === "skip") {
    if (e.committedAt && !unavailable) conflict("A committed answer needs an outcome. It cannot be skipped.");
    // Touch the evidence in the same transaction as session movement to serialize with commitment.
    const tx = await mongoose.startSession();
    try { await tx.withTransaction(async () => {
      const check = await ReviewEvidenceModel.updateOne({ _id: e._id, ...(unavailable ? {} : { committedAt: null }) }, { $set: { lastHeartbeatAt: null }, $inc: { draftVersion: 1 } }, { session: tx });
      if (!check.matchedCount) conflict();
      const left = session.items.filter((i: Doc) => i.state === "pending" && String(i.evidenceId) !== String(e._id)).length;
      const changed = await ReviewSessionModel.updateOne({ _id: id, version: session.version, "items.evidenceId": e._id }, { $set: { "items.$.state": unavailable ? "unavailable" : "skipped", ...(left ? {} : { status: "completed", open: false }) }, $inc: { version: 1 } }, { session: tx });
      if (!changed.modifiedCount) conflict();
    }); } finally { await tx.endSession(); }
  } else if (input.action === "finalize") {
    if (!e.committedAt) throw new Error("Commit your answer before recording its outcome");
    const outcome = evaluateReview(p, e.recallText, e.dontRemember!, input.rating);
    // Freeze the payload; retries never change measured time or the grading decision.
    const frozen = await ReviewEvidenceModel.findOneAndUpdate({ _id: e._id, finalization: null }, { $set: { finalization: {
      grade: e.legacy && e.answer === "partial" ? Math.min(2, outcome.grade) : outcome.grade, confidence: 3, responseSeconds: e.activeSeconds ?? 0, evaluation: e.legacy ? "legacy" : outcome.evaluation,
    } } }, { new: true }) ?? await ReviewEvidenceModel.findById(e._id);
    const finalization = frozen!.finalization;
    const result = await executeReviewSubmission({ userId: uid, queueId: String(e.queueId), reviewEvidenceId: String(e._id),
      commandId: `review-${e._id}`, grade: finalization.grade, confidence: finalization.confidence, responseSeconds: finalization.responseSeconds });
    if (!result.ok) throw Object.assign(new Error(result.error || "Could not save review"), { status: result.status || 500 });
  }
  return readReviewSession(userId, id);
}
