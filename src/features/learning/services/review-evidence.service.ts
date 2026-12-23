import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import { RevisionQueueModel } from "@/features/intelligence/models/intelligence.model";
import { ReviewEvidenceModel } from "../models/review-evidence.model";
import { UserModel } from "@/features/identity/models/user.model";

export async function getReviewEvidence(userId: string, queueId: string) {
  await connectToDatabase();
  const uid = new Types.ObjectId(userId);
  const queue = await RevisionQueueModel.findOne({ _id: queueId, userId: uid, state: { $ne: "retired" } }).lean();
  if (!queue) throw new Error("NOT_FOUND");
  const epoch = (await UserModel.findById(uid).select("learningEpoch").lean())?.learningEpoch ?? 1;
  // An immediate return after submission is feedback on the same recall, not a new successful retry.
  if (queue.dueAt && queue.dueAt > new Date() && queue.state !== "due") {
    const submitted = await ReviewEvidenceModel.findOne({ userId: uid, queueId: queue._id, learningEpoch: epoch, submittedAt: { $ne: null } }).sort({ cycle: -1 });
    if (submitted) return submitted;
  }
  const key = { userId: uid, queueId: queue._id, learningEpoch: epoch, cycle: queue.version ?? 1 };
  try {
    return await ReviewEvidenceModel.findOneAndUpdate(key, { $setOnInsert: key }, { upsert: true, new: true });
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    const resumed = await ReviewEvidenceModel.findOne(key);
    if (!resumed) throw error;
    return resumed;
  }
}
export async function commitReviewEvidence(userId: string, queueId: string, recallText: string, answer: "yes" | "partial" | "no") {
  const evidence = await getReviewEvidence(userId, queueId);
  if (evidence.sessionId) throw new Error("Commit this activity through its review session.");
  // First answer wins, including across tabs and immediate retries.
  await ReviewEvidenceModel.updateOne({ _id: evidence._id, committedAt: null }, { $set: { committedAt: new Date(), recallText, answer } });
  return ReviewEvidenceModel.findById(evidence._id);
}
export async function recordReviewHelp(userId: string, queueId: string, hint?: number) {
  const evidence = await getReviewEvidence(userId, queueId);
  await ReviewEvidenceModel.updateOne({ _id: evidence._id, committedAt: null }, {
    $set: { preAnswerHelp: true }, ...(hint ? { $addToSet: { hints: hint } } : {}),
  });
  return ReviewEvidenceModel.findById(evidence._id);
}
