import { Types } from "mongoose";
import { RevisionHistoryModel } from "@/features/intelligence/models/intelligence.model";
import { reviewIdentity, resolveReviewSources } from "./review-selection.service";
export type ReviewHistoryPage = {
  items: {
    id: string;
    entityType?: string;
    title: string;
    grade: number;
    assisted: boolean | null;
    evaluation: string;
    evidenceType: string;
    reviewedAt: string;
    nextIntervalDays: number;
    nextDueAt: string | null;
    retry: boolean;
    seconds: number;
    question: string | null;
    response: string | null;
    explanation: string | null;
  }[];
  nextCursor: string | null;
};
export async function getReviewHistory(userId: string, cursor?: string): Promise<ReviewHistoryPage> {
  const { uid, epoch } = await reviewIdentity(userId);
  let boundary = {};
  if (cursor) {
    if (!Types.ObjectId.isValid(cursor)) throw new Error("Invalid history cursor");
    const prior = await RevisionHistoryModel.findOne({ _id: cursor, userId: uid, learningEpoch: epoch }).lean();
    if (!prior) throw new Error("Invalid history cursor");
    boundary = { $or: [{ reviewedAt: { $lt: prior.reviewedAt } }, { reviewedAt: prior.reviewedAt, _id: { $lt: prior._id } }] };
  }
  const rows = await RevisionHistoryModel.find({ userId: uid, learningEpoch: epoch, ...boundary }).sort({ reviewedAt: -1, _id: -1 }).limit(21).lean();
  const sources = await resolveReviewSources(rows.slice(0, 20));
  return {
    items: rows.slice(0, 20).map((h: Record<string, any>) => ({
      id: String(h._id),
      entityType: String(h.entityType || "topic"),
      title: h.evidence?.objective || sources.get(`${h.entityType}:${h.entityId}`)?.source.title || sources.get(`${h.entityType}:${h.entityId}`)?.source.name || `Review ${h.entityType}`,
      grade: h.grade,
      assisted: h.evidence?.assisted ?? null,
      evaluation: h.evidence?.evaluation || "legacy",
      evidenceType: h.evidence?.evidenceType || "Not recorded",
      reviewedAt: h.reviewedAt.toISOString(),
      nextIntervalDays: h.nextIntervalDays,
      nextDueAt: h.evidence?.nextDueAt || null,
      retry: Boolean(h.evidence?.retryText),
      seconds: h.responseSeconds,
      question: h.evidence?.promptQuestion || null,
      response: h.evidence?.originalResponse || h.evidence?.recallText || null,
      explanation: h.evidence?.referenceExplanation || null,
    })),
    nextCursor: rows.length > 20 ? String(rows[19]._id) : null,
  };
}
