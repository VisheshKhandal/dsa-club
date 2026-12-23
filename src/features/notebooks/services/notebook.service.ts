import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import { TopicModel, PatternModel, MissionModel, ProblemModel } from "@/features/content/models/content.model";
import { ProblemAttemptModel, BookmarkModel } from "@/features/learning/models/learning.model";
import { PracticeSessionModel } from "@/features/learning/models/practice-session.model";
import { ReviewEvidenceModel } from "@/features/learning/models/review-evidence.model";
import { RevisionQueueModel } from "@/features/intelligence/models/intelligence.model";
import { CheckpointSessionModel } from "@/features/intelligence/models/checkpoint-session.model";
import { evaluateEntitlement } from "@/features/subscription/services/entitlement.service";
import { UserModel } from "@/features/identity/models/user.model";
import { getOrCreatePracticeSession } from "@/features/learning/services/practice-session.service";
import { NotebookResourceModel, NotebookVersionModel, NotebookReadingStateModel, type ResolvedNotebook, type VersionRecord } from "../models/notebook.model";
import { normalizeProblemUrl, restorePage, notebookSchema, type Association, type ReaderData, type NotebookSummary } from "../types";
import { readLocalCatalog, localCatalogNotebooks, stableNotebookId } from "./local-catalog";
export { PRIVATE_HEADERS } from "./http";
const models = { topic: TopicModel, pattern: PatternModel, mission: MissionModel, problem: ProblemModel };
async function epoch(userId: string) { return (await UserModel.findById(userId).select("learningEpoch").lean())?.learningEpoch ?? 1; }
async function activeNotebooks(): Promise<ResolvedNotebook[]> {
  const local = await readLocalCatalog(); if (local) return localCatalogNotebooks(local);
  const resources = await NotebookResourceModel.find({ internal: false, activeVersion: { $ne: null } }).lean();
  if (!resources.length) return [];
  const versions = await NotebookVersionModel.find({ $or: resources.map((r: { key: string; activeVersion: string }) => ({ resourceKey: r.key, version: r.activeVersion })), status: "ready" }).lean() as unknown as VersionRecord[];
  return versions.flatMap(version => { const result = notebookSchema.safeParse(version.mapping);
    return result.success && !result.data.internal && result.data.status === "published" ? [{ id: stableNotebookId(version.resourceKey), resource: result.data, version }] : []; });
}
export async function resolveNotebook(id: string): Promise<ResolvedNotebook> {
  await connectToDatabase(); if (!Types.ObjectId.isValid(id)) throw new Error("NOT_FOUND");
  const notebook = (await activeNotebooks()).find(n => n.id === id || n.resource.legacyIds.includes(id));
  if (!notebook) throw new Error("NOT_FOUND"); return notebook;
}
export async function canReadNotebook(userId: string, r: ResolvedNotebook) {
  const associated = await Promise.all(r.resource.associations.map(async a => {
    const item = await models[a.type].findOne({ slug: a.slug, isPublished: true }).lean();
    if (!item) return false;
    return a.type !== "mission" || ("steps" in item && item.steps?.some((s: { key: string }) => s.key === a.stageKey));
  }));
  if (!associated.length || associated.some(v => !v)) return false;
  return (await evaluateEntitlement({ userId, capability: r.resource.access === "associated" ? "practice_problem" : r.resource.access })).decision === "allowed";
}
export async function authorizeNotebook(userId: string, id: string, download = false) {
  const r = await resolveNotebook(id);
  if (!(await canReadNotebook(userId, r)) || (download && !r.resource.allowDownload)) throw new Error("FORBIDDEN");
  return r;
}
export function notebookSummary(r: ResolvedNotebook, context?: Association): NotebookSummary {
  const association = context ? r.resource.associations.find(a => a.type === context.type && a.slug === context.slug && (a.type !== "mission" || a.stageKey === context.stageKey)) : undefined;
  return { id: r.id, title: r.resource.title, author: r.resource.author, language: r.resource.language, pages: r.resource.pageCount, bytes: r.resource.bytes,
    description: r.resource.description, role: association?.role ?? "supporting", startPage: association?.startPage ?? 1, reason: association?.reason ?? "" };
}
export async function publishedNotebooks(userId: string, context?: Association) {
  await connectToDatabase(); const result: ResolvedNotebook[] = [];
  for (const r of await activeNotebooks()) {
    if (context && !r.resource.associations.some(a => a.type === context.type && a.slug === context.slug && (a.type !== "mission" || a.stageKey === context.stageKey))) continue;
    if (await canReadNotebook(userId, r)) result.push(r);
  }
  const rank = { primary: 0, supporting: 1, shared: 2 };
  return result.sort((a, b) => rank[notebookSummary(a, context).role] - rank[notebookSummary(b, context).role] || a.resource.title.localeCompare(b.resource.title));
}
export async function matchProblems(urls: string[], userId?: string) {
  const problems = await ProblemModel.find({ isPublished: true, source: "leetcode" }).select("slug title sourceUrl externalId").lean();
  const matches = [...new Set(urls.map(normalizeProblemUrl).filter((x): x is string => Boolean(x)))].map(url => ({ url, problem: problems.find((p: { sourceUrl: string; externalId?: string }) => normalizeProblemUrl(p.sourceUrl) === url || (p.externalId && normalizeProblemUrl("https://leetcode.com/problems/" + p.externalId + "/") === url)) }));
  const ids = matches.flatMap(m => m.problem ? [m.problem._id] : []);
  const attempts = userId && ids.length ? await ProblemAttemptModel.find({ userId, learningEpoch: await epoch(userId), problemId: { $in: ids } }).sort({ createdAt: -1 }).lean() : [];
  return matches.map(({ url, problem }) => {
    if (!problem) return { url, title: url.split("/")[4].replaceAll("-", " ") };
    const attempt = attempts.find((a: { problemId: Types.ObjectId }) => String(a.problemId) === String(problem._id));
    return { url, title: problem.title, href: "/practice/problems/" + problem.slug,
      status: attempt ? attempt.status + " · " + (attempt.strategy === "independent" ? "unaided" : "assisted") + " · " + attempt.outcomeSource : "Not attempted" };
  });
}
async function readingState(userId: string, r: ResolvedNotebook) {
  let state = await NotebookReadingStateModel.findOne({ userId, sliceId: r.id }).lean();
  if (!state && r.resource.legacyIds.length) {
    const legacy = await NotebookReadingStateModel.findOne({ userId, sliceId: { $in: r.resource.legacyIds } }).sort({ updatedAt: -1 }).lean();
    if (legacy) {
      await NotebookReadingStateModel.updateOne({ userId, sliceId: r.id }, { $setOnInsert: { page: restorePage(legacy.page, 1, r.resource.pageCount), brightness: legacy.brightness ?? 1,
        savedPages: (legacy.savedPages ?? []).filter((p: number) => p <= r.resource.pageCount), version: r.version.version } }, { upsert: true });
      state = await NotebookReadingStateModel.findOne({ userId, sliceId: r.id }).lean();
    }
  }
  return state;
}
/** Every byte of the whole book may reveal help. Match actual source problem URLs, never guessed slugs. No learning credit. */
export async function recordNotebookExposure(userId: string, r: ResolvedNotebook) {
  await readingState(userId, r);
  const learningEpoch = await epoch(userId), uid = new Types.ObjectId(userId);
  const slugs = r.resource.associations.filter(a => a.type === "problem").map(a => a.slug);
  const urls = new Set(r.resource.problemUrls.map(normalizeProblemUrl).filter((u): u is string => Boolean(u)));
  const problems = await ProblemModel.find({ isPublished: true }).select("_id slug sourceUrl").lean();
  const problemIds = problems.filter((p: { slug: string; sourceUrl: string }) => { const url = normalizeProblemUrl(p.sourceUrl); return slugs.includes(p.slug) || (url !== null && urls.has(url)); }).map((p: { _id: Types.ObjectId }) => p._id);
  if (problemIds.length) await PracticeSessionModel.updateMany({ userId: uid, learningEpoch, problemId: { $in: problemIds }, state: { $in: ["active", "paused"] } }, { $set: { editorialViewed: true } });
  const entities = [...problemIds];
  for (const a of r.resource.associations.filter(a => a.type !== "problem")) { const entity = await models[a.type].findOne({ slug: a.slug, isPublished: true }).select("_id").lean(); if (entity) entities.push(entity._id); }
  const queues = await RevisionQueueModel.find({ userId: uid, entityId: { $in: entities } }).select("_id").lean();
  await ReviewEvidenceModel.updateMany({ userId: uid, learningEpoch, queueId: { $in: queues.map((q: { _id: Types.ObjectId }) => q._id) }, committedAt: null, submittedAt: null }, { $set: { preAnswerHelp: true } });
  const topicSlugs = r.resource.associations.filter(a => a.type === "topic").map(a => a.slug);
  if (topicSlugs.length) await CheckpointSessionModel.updateMany({ userId: uid, learningEpoch, topicSlug: { $in: topicSlugs }, status: { $in: ["started", "paused"] } }, { $set: { solutionViewed: true } });
  await NotebookReadingStateModel.updateOne({ userId, sliceId: r.id }, { $set: { openedAt: new Date() } }, { upsert: true });
}
export async function readerData(userId: string, r: ResolvedNotebook): Promise<ReaderData> {
  await recordNotebookExposure(userId, r); const position = await readingState(userId, r);
  const bookmarked = Boolean(await BookmarkModel.exists({ userId, entityType: "resource", entityId: { $in: [r.id, ...r.resource.legacyIds] } }));
  const context: ReaderData["context"] = { topics: [], patterns: [], missions: [] };
  for (const a of r.resource.associations) {
    if (a.type === "problem") continue;
    const entity = await models[a.type].findOne({ slug: a.slug, isPublished: true }).lean(); if (!entity) continue;
    if (a.type === "topic") context.topics.push({ title: entity.name, href: "/learn/topics/" + a.slug });
    if (a.type === "pattern") context.patterns.push({ title: entity.name, href: "/patterns/" + a.slug });
    if (a.type === "mission") context.missions.push({ title: entity.title, href: "/missions/" + a.slug + "?step=" + encodeURIComponent(a.stageKey!) });
  }
  return { ...notebookSummary(r), version: r.version.version, pdfUrl: "/api/notebooks/" + r.id + "?mode=pdf", allowDownload: r.resource.allowDownload,
    chapters: r.resource.chapters, layoutIssues: r.resource.layoutIssues, context, problems: await matchProblems(r.resource.problemUrls, userId),
    position: { page: restorePage(position?.page, 1, r.resource.pageCount), brightness: position?.brightness ?? 1, bookmarked, savedPages: (position?.savedPages ?? []).filter((p: number) => p >= 1 && p <= r.resource.pageCount) } };
}
export async function startNotebookPractice(userId: string, r: ResolvedNotebook, sourceUrl: string) {
  const normalized = normalizeProblemUrl(sourceUrl);
  if (!normalized || !r.resource.problemUrls.some(u => normalizeProblemUrl(u) === normalized)) throw new Error("FORBIDDEN");
  const matches = await matchProblems([normalized]); const href = matches[0]?.href;
  if (!href) throw new Error("NOT_FOUND");
  const problem = await ProblemModel.findOne({ slug: href.split("/").at(-1), isPublished: true }).select("_id").lean();
  if (!problem) throw new Error("NOT_FOUND");
  const session = await getOrCreatePracticeSession({ userId, problemId: String(problem._id), sourceSurface: "notebook-reader" });
  await PracticeSessionModel.updateOne({ _id: session.sessionId, userId, state: { $in: ["active", "paused"] } }, { $set: { editorialViewed: true } });
  return { href };
}
export async function searchNotebookSections(userId: string, query: string, limit: number) {
  const needle = query.trim().toLowerCase(); if (!needle) return [];
  const results = [];
  for (const r of await publishedNotebooks(userId)) {
    if ((r.resource.title + " " + r.resource.description).toLowerCase().includes(needle)) results.push({ title: r.resource.title, category: "Field Notes", href: "/learn/notes/" + r.id, description: "Complete PDF · " + r.resource.pageCount + " pages · " + r.resource.description.slice(0, 120) });
    for (const c of r.resource.chapters) if ((c.title + " " + c.purpose + " " + c.description).toLowerCase().includes(needle)) results.push({ title: c.title, category: "Field Notes", href: "/learn/notes/" + r.id + "?notesPage=" + c.page, description: r.resource.title + " · page " + c.page + " · " + c.purpose.slice(0, 120) });
    if (results.length >= limit) break;
  }
  return results.slice(0, limit);
}
