import { Schema, model } from "mongoose";
import { getModel } from "@/lib/db/model";
import { objectId, withTimestamps } from "@/lib/db/schema";
import type { NotebookMapping } from "../types";

const resource = withTimestamps(new Schema({
  key: { type: String, required: true, unique: true }, title: String, author: String, language: String,
  internal: { type: Boolean, default: false }, activeVersion: { type: String, default: null },
  previousVersion: { type: String, default: null },
}));
const version = withTimestamps(new Schema({
  resourceKey: { type: String, required: true }, version: { type: String, required: true },
  sourceHash: { type: String, required: true }, mappingHash: { type: String, required: true },
  status: { type: String, enum: ["prepared", "ready", "retired"], default: "prepared" },
  mapping: { type: Schema.Types.Mixed, required: true }, assetKey: { type: String, required: true },
  failures: [String], unresolvedLinks: [String], publishedAt: Date,
}));
version.index({ resourceKey: 1, version: 1 }, { unique: true });
const document = withTimestamps(new Schema({
  key: { type: String, required: true, unique: true }, resourceKey: { type: String, required: true },
}));
const reading = withTimestamps(new Schema({
  // Retain the field name so existing reading records can migrate without losing progress.
  userId: { type: objectId, required: true }, sliceId: { type: objectId, required: true },
  page: { type: Number, default: 1 }, version: String,
  brightness: { type: Number, default: 1 }, bookmarked: { type: Boolean, default: false }, openedAt: Date,
  savedPages: { type: [Number], default: [] },
}));
reading.index({ userId: 1, sliceId: 1 }, { unique: true });

export type VersionRecord = { resourceKey: string; version: string; sourceHash: string; mappingHash: string; status: string;
  mapping: NotebookMapping; assetKey: string; failures: string[]; unresolvedLinks: string[] };
export type ResolvedNotebook = { id: string; resource: NotebookMapping; version: VersionRecord };
export const NotebookResourceModel = getModel("NotebookResource", () => model("NotebookResource", resource));
export const NotebookVersionModel = getModel("NotebookVersion", () => model("NotebookVersion", version));
export const NotebookDocumentModel = getModel("NotebookDocument", () => model("NotebookDocument", document));
export const NotebookReadingStateModel = getModel("NotebookReadingState", () => model("NotebookReadingState", reading));
