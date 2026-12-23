import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";
import type { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import {
  RevisionQueueModel,
} from "@/features/intelligence/models/intelligence.model";
import { nextReviewDay } from "./review-time";

export type ReviewGrade = 0 | 1 | 2 | 3 | 4 | 5;

export interface ComputeScheduleInput {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
}

/**
 * Computes the next spaced repetition schedule.
 * Explicitly guards:
 * 1. Valid zero grades remain zero (never coerced upward).
 * 2. Guided reviews (assisted = true) do NOT count as independent retention and do not advance repetition counts.
 * 3. Failures reset interval to 1 day and increment lapses.
 */
export function computeSchedule(
  current: ComputeScheduleInput,
  grade: ReviewGrade,
  confidence: number,
  reviewedAt: Date,
  options?: { assisted?: boolean; hintsUsed?: number; timezone?: string }
) {
  const isAssisted = Boolean(options?.assisted || (options?.hintsUsed && options.hintsUsed > 0));
  const failure = grade < 3 || isAssisted;

  // Grade 0 invariance: absolute failure
  const confidenceModifier = failure ? -0.15 : (confidence - 3) * 0.08;

  // Clamp ease factor conservatively
  const easeFactor = Math.min(
    3.0,
    Math.max(
      1.3,
      current.easeFactor + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)) + confidenceModifier
    )
  );

  let intervalDays: number;
  let repetitions: number;
  let lapses = current.lapses;

  if (failure) {
    intervalDays = 1;
    repetitions = 0;
    lapses += 1;
  } else {
    repetitions = current.repetitions + 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 3;
    } else {
      intervalDays = Math.min(180, Math.max(1, Math.round(current.intervalDays * easeFactor)));
    }
  }

  return {
    intervalDays,
    easeFactor,
    repetitions,
    lapses,
    dueAt: options?.timezone ? nextReviewDay(reviewedAt, intervalDays, options.timezone) : addDays(startOfDay(reviewedAt), intervalDays),
  };
}

export async function recordRevision(input: {
  userId: Types.ObjectId;
  queueId: Types.ObjectId;
  grade: ReviewGrade;
  confidence: number;
  responseSeconds: number;
  reviewedAt?: Date;
  evidence?: any;
  assisted?: boolean;
  hintsUsed?: number;
}) {
  // Compatibility wrapper: use the same atomic boundary as the session player.
  const { executeReviewSubmission } = await import("@/features/learning/services/learning-command.service");
  const evidence = await (await import("@/features/learning/models/review-evidence.model")).ReviewEvidenceModel.findOne({ userId: input.userId, queueId: input.queueId, submittedAt: null, committedAt: { $ne: null } }).sort({ cycle: -1 });
  if (!evidence) throw new Error("A committed review attempt is required.");
  const result = await executeReviewSubmission({ ...input, queueId: String(input.queueId), reviewEvidenceId: String(evidence._id), commandId: `review-${evidence._id}` });
  if (!result.ok) throw new Error(result.error || "Review could not be saved");
  return RevisionQueueModel.findById(input.queueId);
}

export async function markOverdueRevisions(userId: Types.ObjectId, now = new Date()) {
  await connectToDatabase();
  return RevisionQueueModel.updateMany(
    {
      userId,
      state: { $in: ["scheduled", "snoozed"] },
      dueAt: { $lte: now },
      $or: [{ snoozedUntil: null }, { snoozedUntil: { $lte: now } }],
    },
    { $set: { state: "due" } }
  );
}

/**
 * Capacity-aware revision batch selector.
 * Caps the returned review batch to realistic daily capacity (default 5 items)
 * to prevent backlog paralysis, while keeping all records safely in the queue.
 * Provides clear learner-facing explanations for why items returned.
 */
export async function getCapacityBoundedRevisions(params: {
  userId: Types.ObjectId;
  maxDailyItems?: number;
  now?: Date;
}) {
  const { getReviewOverview } = await import("./review-selection.service");
  const overview = await getReviewOverview(String(params.userId), undefined, params.now);
  return overview.selected.slice(0, Math.max(1, params.maxDailyItems ?? 5)).map(c => ({
    queueId: c.id, entityId: c.entityId, entityType: c.entityType, title: c.title, slug: c.sourceSlug,
    reviewReason: c.repair ? "mistake_repair" : "due_spaced_retention", expectedRetrieval: "independent_recall",
    explanation: c.reason, priority: c.priority, repetitions: 0, lapses: 0,
  }));
}
