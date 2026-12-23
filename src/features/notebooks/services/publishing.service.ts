import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db/mongodb";
import { TopicModel, PatternModel, MissionModel, ProblemModel } from "@/features/content/models/content.model";
import { NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, type VersionRecord } from "../models/notebook.model";
import { notebookSchema, validateDocument, normalizeProblemUrl, type NotebookMapping } from "../types";
import { readNotebookAsset } from "./storage";
import { stableNotebookId } from "./local-catalog";
export function mappingVersion(mapping: NotebookMapping) {
  const hash = createHash("sha256").update(JSON.stringify(mapping)).digest("hex");
  return { mappingHash: hash, version: mapping.sourceHash + "-" + hash.slice(0, 12) };
}
export async function validateNotebook(mapping: NotebookMapping) {
  const failures = validateDocument(mapping);
  const models = { topic: TopicModel, pattern: PatternModel, mission: MissionModel, problem: ProblemModel };
  for (const a of mapping.associations) {
    const entity = await models[a.type].findOne({ slug: a.slug, isPublished: true }).lean();
    if (!entity) failures.push("Unknown/unpublished " + a.type + "/" + a.slug);
    if (a.type === "mission" && entity && !("steps" in entity && entity.steps?.some((s: { key: string }) => s.key === a.stageKey))) failures.push("Unknown mission stage " + a.stageKey);
  }
  try {
    const bytes = await readNotebookAsset(mapping.id + "/" + mapping.sourceHash + "/original.pdf");
    if (bytes.length !== mapping.bytes || bytes.toString("ascii", 0, 5) !== "%PDF-" || createHash("sha256").update(bytes).digest("hex") !== mapping.sourceHash) failures.push("Original PDF size/hash mismatch");
  } catch { failures.push("Original PDF unavailable; run prepare first"); }
  const problems = await ProblemModel.find({ isPublished: true, source: "leetcode" }).select("sourceUrl externalId").lean();
  const known = new Set(problems.flatMap((p: { sourceUrl: string; externalId?: string }) => [normalizeProblemUrl(p.sourceUrl), p.externalId ? normalizeProblemUrl("https://leetcode.com/problems/" + p.externalId + "/") : null]));
  return { failures: [...new Set(failures)], unresolvedLinks: mapping.problemUrls.filter(u => !known.has(normalizeProblemUrl(u))) };
}
export async function importNotebook(input: unknown) {
  const mapping = notebookSchema.parse(input); if (mapping.internal || /audit/i.test(mapping.id)) throw new Error("INTERNAL_DOCUMENT");
  await connectToDatabase();
  const { version, mappingHash } = mappingVersion(mapping), key = { resourceKey: mapping.id, version };
  const previous = await NotebookVersionModel.findOne(key).lean();
  if (previous) return { version, skipped: true, failures: previous.failures };
  const report = await validateNotebook(mapping);
  await NotebookResourceModel.updateOne({ key: mapping.id }, { $setOnInsert: { key: mapping.id, internal: false, title: mapping.title, author: mapping.author, language: mapping.language } }, { upsert: true });
  await NotebookDocumentModel.updateOne({ key: mapping.id }, { $setOnInsert: { _id: stableNotebookId(mapping.id), resourceKey: mapping.id } }, { upsert: true });
  await NotebookVersionModel.updateOne(key, { $setOnInsert: { ...key, mappingHash, sourceHash: mapping.sourceHash, mapping,
    assetKey: mapping.id + "/" + mapping.sourceHash + "/original.pdf", status: report.failures.length ? "prepared" : "ready", ...report } }, { upsert: true });
  return { version, skipped: false, ...report };
}
export async function retryNotebook(resourceKey: string, version: string) {
  await connectToDatabase();
  const record = await NotebookVersionModel.findOne({ resourceKey, version }).lean() as unknown as VersionRecord | null;
  if (!record) throw new Error("NOT_FOUND");
  const report = await validateNotebook(notebookSchema.parse(record.mapping));
  await NotebookVersionModel.updateOne({ resourceKey, version }, { $set: { ...report, status: report.failures.length ? "prepared" : "ready" } }); return report;
}
export async function activateNotebook(resourceKey: string, version: string) {
  await connectToDatabase();
  const record = await NotebookVersionModel.findOne({ resourceKey, version, status: "ready" }).lean() as unknown as VersionRecord | null;
  if (!record || record.mapping.internal || record.mapping.status !== "published") throw new Error("VERSION_NOT_READY");
  if ((await retryNotebook(resourceKey, version)).failures.length) throw new Error("VALIDATION_FAILED");
  const resource = await NotebookResourceModel.findOne({ key: resourceKey, internal: false }).lean();
  if (!resource) throw new Error("NOT_FOUND"); if (resource.activeVersion === version) return;
  const result = await NotebookResourceModel.updateOne({ key: resourceKey, activeVersion: resource.activeVersion }, { $set: {
    activeVersion: version, previousVersion: resource.activeVersion, title: record.mapping.title, author: record.mapping.author, language: record.mapping.language } });
  if (!result.modifiedCount) throw new Error("ACTIVATION_CONFLICT");
  await NotebookVersionModel.updateOne({ resourceKey, version }, { $set: { publishedAt: new Date() } });
}
export async function rollbackNotebook(resourceKey: string) {
  await connectToDatabase(); const r = await NotebookResourceModel.findOne({ key: resourceKey }).lean();
  if (!r?.previousVersion) throw new Error("NO_PREVIOUS_VERSION"); return activateNotebook(resourceKey, r.previousVersion);
}
export async function retireNotebook(resourceKey: string) {
  await connectToDatabase(); await NotebookResourceModel.updateOne({ key: resourceKey }, [{ $set: { previousVersion: "$activeVersion", activeVersion: null } }]);
}
