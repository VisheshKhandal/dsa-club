import { Schema, model } from "mongoose";
import { getModel } from "@/lib/db/model";
import { objectId, withTimestamps } from "@/lib/db/schema";

const schema = withTimestamps(new Schema({
  userId: { type: objectId, required: true }, queueId: { type: objectId, required: true },
  learningEpoch: { type: Number, required: true }, cycle: { type: Number, required: true },
  committedAt: { type: Date, default: null }, recallText: { type: String, default: "", maxlength: 10000 },
  answer: { type: String, enum: ["yes", "partial", "no", null], default: null },
  preAnswerHelp: { type: Boolean, default: false }, hints: [Number],
  submittedAt: { type: Date, default: null },
  sessionId: { type: objectId, default: null },
  opportunityKey: { type: String, default: null },
  queueVersion: { type: Number, default: null },
  prompt: { type: Schema.Types.Mixed, default: null },
  sourceSlug: { type: String, default: "" }, topicId: { type: objectId, default: null },
  planTaskId: { type: objectId, default: null },
  repairId: { type: String, default: null },
  legacy: { type: Boolean, default: false },
  draft: { type: String, default: "", maxlength: 10000 }, draftVersion: { type: Number, default: 0 },
  dontRemember: { type: Boolean, default: false }, feedbackViewedAt: { type: Date, default: null },
  retryText: { type: String, default: "", maxlength: 10000 },
  activeSeconds: { type: Number, default: 0, min: 0 }, lastHeartbeatAt: { type: Date, default: null },
  finalization: { type: Schema.Types.Mixed, default: null }, receipt: { type: Schema.Types.Mixed, default: null },
}));
schema.index({ userId: 1, queueId: 1, learningEpoch: 1, cycle: 1 }, { unique: true });
export const ReviewEvidenceModel = getModel("ReviewEvidence", () => model("ReviewEvidence", schema));
