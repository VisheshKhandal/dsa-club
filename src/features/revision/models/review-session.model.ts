import { Schema, model } from "mongoose";
import { getModel } from "@/lib/db/model";
import { objectId, withTimestamps } from "@/lib/db/schema";

const item = new Schema({ queueId: { type: objectId, required: true }, evidenceId: { type: objectId, required: true },
  title: String, reason: String, minutes: Number, state: { type: String, enum: ["pending", "completed", "skipped", "unavailable"], default: "pending" },
  result: { type: Schema.Types.Mixed, default: null } });
const schema = withTimestamps(new Schema({
  userId: { type: objectId, required: true }, learningEpoch: { type: Number, required: true },
  status: { type: String, enum: ["active", "paused", "completed", "ended"], default: "active" },
  open: { type: Boolean, default: true }, items: { type: [item], default: [] },
  budgetMinutes: { type: Number, required: true }, version: { type: Number, default: 1 },
}));
schema.index({ userId: 1, learningEpoch: 1 }, { unique: true, partialFilterExpression: { open: true } });
schema.index({ userId: 1, learningEpoch: 1, createdAt: -1 });
export const ReviewSessionModel = getModel("ReviewSession", () => model("ReviewSession", schema));
