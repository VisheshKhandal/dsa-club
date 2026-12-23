import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose, { Types } from "mongoose";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { TopicModel, ProblemModel } from "@/features/content/models/content.model";
import { UserModel } from "@/features/identity/models/user.model";
import { BookmarkModel, ProblemAttemptModel } from "@/features/learning/models/learning.model";
import { PracticeSessionModel } from "@/features/learning/models/practice-session.model";
import { ReviewEvidenceModel } from "@/features/learning/models/review-evidence.model";
import { RevisionQueueModel, RevisionHistoryModel } from "@/features/intelligence/models/intelligence.model";
import { CheckpointSessionModel } from "@/features/intelligence/models/checkpoint-session.model";
import { LearningEventModel } from "@/features/intelligence/models/learning-event.model";
import { NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel } from "./models/notebook.model";
import { importNotebook, activateNotebook, rollbackNotebook, retireNotebook } from "./services/publishing.service";
import { publishedNotebooks, resolveNotebook, readerData, searchNotebookSections, matchProblems, recordNotebookExposure } from "./services/notebook.service";
import { normalizeProblemUrl, restorePage, notebookSchema, validateDocument, type NotebookMapping } from "./types";
import { validAssetKey, parseByteRange } from "./services/storage";
import { publishLocalCatalog, rollbackLocalCatalog, retireLocalCatalog } from "./services/local-publishing.service";
import { readLocalCatalog, stableNotebookId } from "./services/local-catalog";
import { getReviewEvidence, commitReviewEvidence, recordReviewHelp } from "@/features/learning/services/review-evidence.service";
import { executePracticeSubmission, executeReviewSubmission } from "@/features/learning/services/learning-command.service";
import { getOrCreatePracticeSession, startFreshAttempt } from "@/features/learning/services/practice-session.service";
import { GET, POST } from "@/app/api/notebooks/[id]/route";
const identity = vi.hoisted(() => ({ userId: "", authorized: true }));
vi.mock("@/lib/rbac", () => ({ requireAuth: vi.fn(async () => { if (!identity.authorized) throw new Error("UNAUTHORIZED"); return { userId: identity.userId }; }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: vi.fn(fn => fn) }));
vi.mock("@/lib/auth-guard", () => ({ requireUserId: vi.fn(async () => identity.userId) }));
let repl: MongoMemoryReplSet, storage: string, problemId: string;
const pdfBytes = Buffer.from("%PDF-1.4\nFull original fixture bytes, first page, middle page, last page.\n%%EOF\n");
const hash = createHash("sha256").update(pdfBytes).digest("hex"), legacyId = new Types.ObjectId().toString();
function mapping(): NotebookMapping { return notebookSchema.parse({ id: "test-notebook", title: "Complete Arrays Notebook", author: "Fixture author", language: "C++17",
  sourceHash: hash, source: "sources/notebooks/test.pdf", pageCount: 3, bytes: pdfBytes.length, internal: false, status: "published", description: "Full original PDF",
  associations: [{ type: "topic", slug: "arrays", role: "primary" }, { type: "problem", slug: "internal-two-sum-slug" }], chapters: [{ key: "invariant", title: "Reviewed invariant", page: 1, endPage: 1, purpose: "Prove the safe move", description: "Two arrows converge." }],
  problemUrls: ["https://leetcode.com/problems/two-sum/"], legacyIds: [legacyId] }); }
async function activate(input = mapping()) { const result = await importNotebook(input); expect(result.failures).toEqual([]); await activateNotebook(input.id, result.version); return { version: result.version, id: stableNotebookId(input.id) }; }
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (id: string, query = "", range?: string) => new Request("http://localhost/api/notebooks/" + id + query, { headers: range ? { range } : {} });
const post = (id: string, value: unknown) => new Request("http://localhost/api/notebooks/" + id, { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify(value) });
beforeAll(async () => {
  repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); process.env.MONGODB_URI = repl.getUri(); process.env.NOTEBOOK_STORAGE = "local";
  await mongoose.connect(process.env.MONGODB_URI); storage = await mkdtemp(path.join(os.tmpdir(), "dsa-full-pdf-")); process.env.NOTEBOOK_STORAGE_ROOT = storage;
  await mkdir(path.join(storage, "test-notebook", hash), { recursive: true }); await writeFile(path.join(storage, "test-notebook", hash, "original.pdf"), pdfBytes);
  for (const m of [NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel, BookmarkModel, ReviewEvidenceModel, PracticeSessionModel, RevisionQueueModel, RevisionHistoryModel]) await m.createIndexes();
}, 60000);
afterAll(async () => { await mongoose.disconnect(); await repl.stop(); await rm(storage, { recursive: true, force: true }); }, 30000);
beforeEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
  identity.authorized = true; identity.userId = String((await UserModel.create({ name: "Test learner", email: "full-pdf@example.test" }))._id);
  const topic = await TopicModel.create({ slug: "arrays", name: "Arrays", description: "Arrays", order: 1, difficulty: "easy", estimatedMinutes: 60, isPublished: true });
  problemId = String((await ProblemModel.create({ slug: "internal-two-sum-slug", title: "Two Sum", summary: "Find a pair", source: "leetcode", sourceUrl: "https://leetcode.com/problems/two-sum/description/?x=1", topicIds: [topic._id], patternIds: [], difficulty: "easy", estimatedMinutes: 20, isPublished: true }))._id);
});
describe("Full-document versions", () => {
  it("keeps immutable editions and stable IDs through idempotent import, activation and rollback", async () => {
    const first = await activate(); expect((await importNotebook(mapping())).skipped).toBe(true);
    const next = mapping(); next.title = "New editorial edition"; const imported = await importNotebook(next);
    expect((await resolveNotebook(first.id)).resource.title).toBe("Complete Arrays Notebook");
    await activateNotebook(next.id, imported.version); expect((await resolveNotebook(first.id)).resource.title).toBe(next.title);
    await rollbackNotebook(next.id); expect((await resolveNotebook(first.id)).version.version).toBe(first.version);
    expect(await NotebookDocumentModel.countDocuments()).toBe(1);
  });
  it("rejects internal sources, invalid destinations and traversal, and excludes drafts/retired books", async () => {
    await expect(importNotebook({ ...mapping(), internal: true })).rejects.toThrow("INTERNAL");
    const invalid = mapping(); invalid.chapters[0].endPage = 99; expect(validateDocument(invalid)).toContain("Chapter is outside the PDF");
    expect(validateDocument({ ...mapping(), source: "sources/notebooks/../secret.pdf" })).toContain("Invalid original source path");
    const draft = mapping(); draft.status = "draft"; const imported = await importNotebook(draft); await expect(activateNotebook(draft.id, imported.version)).rejects.toThrow("NOT_READY");
    const { id } = await activate(); await retireNotebook("test-notebook"); await expect(resolveNotebook(id)).rejects.toThrow("NOT_FOUND");
  });
  it("does not activate a missing or tampered original", async () => {
    const bad = mapping(); bad.bytes += 1; const result = await importNotebook(bad); expect(result.failures).toContain("Original PDF size/hash mismatch");
    await expect(activateNotebook(bad.id, result.version)).rejects.toThrow("NOT_READY");
  });
});
describe("Controlled original PDF delivery", () => {
  it("serves the whole original, including its end, rather than a selected page image", async () => {
    const { id } = await activate(); const info = await (await GET(req(id), ctx(id))).json(); expect(info.pages).toBe(3); expect(info.pdfUrl).toContain("mode=pdf"); expect(info.pagesMeta).toBeUndefined();
    const response = await GET(req(id, "?mode=pdf"), ctx(id)); expect(response.status).toBe(200); expect(response.headers.get("content-type")).toBe("application/pdf"); expect(Buffer.from(await response.arrayBuffer())).toEqual(pdfBytes);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const end = await GET(req(id, "?mode=pdf", "bytes=-6"), ctx(id)); expect(end.status).toBe(206); expect(Buffer.from(await end.arrayBuffer())).toEqual(pdfBytes.subarray(-6));
  });
  it("authorizes every range request and blocks downloads, old image/text routes and forged access values", async () => {
    const { id } = await activate(); identity.authorized = false;
    for (const mode of ["reader", "pdf", "download"]) expect((await GET(req(id, "?mode=" + mode, "bytes=0-4"), ctx(id))).status).toBe(401);
    identity.authorized = true;
    expect((await GET(req(id, "?mode=download"), ctx(id))).status).toBe(403);
    expect((await GET(req(id, "?mode=image&page=1"), ctx(id))).status).toBe(404);
    expect((await GET(req(id, "?mode=text&page=1"), ctx(id))).status).toBe(404);
    const restricted = mapping(); restricted.access = "checkpoint_submit"; const next = await importNotebook(restricted); await activateNotebook(restricted.id, next.version);
    expect((await GET(req(id, "?mode=pdf&phase=reflect&tier=pro"), ctx(id))).status).toBe(403);
    expect(await searchNotebookSections(identity.userId, "invariant", 10)).toEqual([]);
  });
  it("returns exact single ranges and rejects invalid/multipart ranges without leaking public caches", async () => {
    const { id } = await activate();
    const response = await GET(req(id, "?mode=pdf", "bytes=0-4"), ctx(id)); expect(response.status).toBe(206); expect(await response.text()).toBe("%PDF-"); expect(response.headers.get("content-range")).toBe("bytes 0-4/" + pdfBytes.length);
    for (const range of ["bytes=999999-", "bytes=10-2", "bytes=0-2,4-8", "bytes=-0"]) expect((await GET(req(id, "?mode=pdf", range), ctx(id))).status).toBe(416);
    expect(parseByteRange("bytes=5-", 10)).toEqual({ start: 5, end: 9 }); expect(validAssetKey("test/" + hash + "/original.pdf")).toBe(true); expect(validAssetKey("test/" + hash + "/1-1200.webp")).toBe(false);
  });
});
describe("Reading, bookmarks and intelligence", () => {
  it("saves positions and multiple page bookmarks anywhere in the complete PDF without learning credit", async () => {
    const { id } = await activate(); expect((await POST(post(id, { page: 3, brightness: 0.8, bookmarked: true, savedPages: [3, 1, 3] }), ctx(id))).status).toBe(200);
    const data = await readerData(identity.userId, await resolveNotebook(id)); expect(data.position).toEqual({ page: 3, brightness: 0.8, bookmarked: true, savedPages: [1, 3] });
    expect(await LearningEventModel.countDocuments()).toBe(0); expect(await ProblemAttemptModel.countDocuments()).toBe(0);
    expect((await POST(post(id, { page: 4, brightness: 1 }), ctx(id))).status).toBe(400); expect(restorePage(99, 1, 3)).toBe(1);
  });
  it("migrates legacy section links, saved positions and bookmarks to the complete original", async () => {
    const { id } = await activate(); await NotebookReadingStateModel.create({ userId: identity.userId, sliceId: legacyId, page: 3, brightness: 0.75 });
    await BookmarkModel.create({ userId: identity.userId, entityType: "resource", entityId: legacyId });
    expect((await resolveNotebook(legacyId)).id).toBe(id);
    const data = await readerData(identity.userId, await resolveNotebook(legacyId)); expect(data.position.page).toBe(3); expect(data.position.bookmarked).toBe(true);
    await POST(post(id, { page: 3, brightness: 1, bookmarked: false }), ctx(id)); expect(await BookmarkModel.countDocuments()).toBe(0);
  });
  it("matches genuine problem identifiers and starts an assisted actual session only for valid source links", async () => {
    const { id } = await activate(); const matches = await matchProblems(["https://leetcode.com/problems/two-sum/", "https://leetcode.com/problems/not-in-app/"]);
    expect(matches[0].href).toBe("/practice/problems/internal-two-sum-slug"); expect(matches[1].href).toBeUndefined();
    const response = await POST(post(id, { action: "practice", url: "https://leetcode.com/problems/two-sum/" }), ctx(id)); expect(response.status).toBe(200);
    expect((await getOrCreatePracticeSession({ userId: identity.userId, problemId })).editorialViewed).toBe(true);
    expect((await POST(post(id, { action: "practice", url: "https://leetcode.com/problems/not-in-source/" }), ctx(id))).status).toBe(403);
    expect(normalizeProblemUrl("javascript:alert(1)")).toBeNull();
  });
  it("searches approved whole-document metadata and native chapter guides with direct page links", async () => {
    await activate(); const hits = await searchNotebookSections(identity.userId, "invariant", 10); expect(hits[0].href).toContain("?notesPage=1");
    expect(await searchNotebookSections(identity.userId, "not extracted page", 10)).toEqual([]);
  });
});
describe("Local activation", () => {
  async function local(run: () => Promise<void>) {
    const root = await mkdtemp(path.join(storage, "catalog-")); vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("NOTEBOOK_CATALOG", "local"); vi.stubEnv("NOTEBOOK_CATALOG_ROOT", root);
    try { await run(); } finally { vi.unstubAllEnvs(); }
  }
  it("activates complete originals with no notebook database writes, skips unchanged editions and rolls back safely", async () => local(async () => {
    expect(await readLocalCatalog()).toBeNull(); const input = { schemaVersion: 2, notebooks: [mapping()] };
    await publishLocalCatalog(input); expect((await publishLocalCatalog(input)).skipped).toBe(true); expect(await NotebookVersionModel.countDocuments()).toBe(0);
    const [r] = await publishedNotebooks(identity.userId); expect(r.resource.pageCount).toBe(3);
    const next = mapping(); next.title = "Updated full book"; await publishLocalCatalog({ schemaVersion: 2, notebooks: [next] }); expect((await resolveNotebook(r.id)).resource.title).toBe(next.title);
    const bad = mapping(); bad.bytes++; await expect(publishLocalCatalog({ schemaVersion: 2, notebooks: [bad] })).rejects.toThrow("mismatch"); expect((await resolveNotebook(r.id)).resource.title).toBe(next.title);
    await rollbackLocalCatalog(); expect((await resolveNotebook(r.id)).resource.title).toBe(mapping().title);
    await retireLocalCatalog(); expect(await publishedNotebooks(identity.userId)).toEqual([]);
  }));
  it("never enables the development catalog in production", async () => local(async () => { await publishLocalCatalog({ schemaVersion: 2, notebooks: [mapping()] }); vi.stubEnv("NODE_ENV", "production"); expect(await readLocalCatalog()).toBeNull(); }));
});
describe("Durable learning evidence", () => {
  it("preserves help in the actual attempt through refresh, submission and a new attempt", async () => {
    const { id } = await activate(); const session = await getOrCreatePracticeSession({ userId: identity.userId, problemId });
    await readerData(identity.userId, await resolveNotebook(id)); expect((await getOrCreatePracticeSession({ userId: identity.userId, problemId })).editorialViewed).toBe(true);
    const result = await executePracticeSubmission({ userId: identity.userId, commandId: "full-pdf-attempt", sessionId: session.sessionId, problemId, status: "solved", strategy: "independent", durationSeconds: 20, selfConfidence: 3, perceivedDifficulty: 3 });
    expect(result.ok).toBe(true); const attempt = await ProblemAttemptModel.findOne({ commandId: "full-pdf-attempt" }).lean(); expect(attempt?.editorialViewed).toBe(true); expect(attempt?.strategy).not.toBe("independent");
    await startFreshAttempt(identity.userId, problemId); expect((await ProblemAttemptModel.findById(attempt!._id))?.editorialViewed).toBe(true);
  });
  it("records checkpoint exposure without marking understanding or completing the checkpoint", async () => {
    const { id } = await activate(); await CheckpointSessionModel.create({ sessionId: "full-pdf-checkpoint", userId: identity.userId, learningEpoch: 1, topicSlug: "arrays", itemKey: "fixture", itemVersion: "1", capability: "boundary", itemType: "boundary_reasoning" });
    await recordNotebookExposure(identity.userId, await resolveNotebook(id)); const checkpoint = await CheckpointSessionModel.findOne({ sessionId: "full-pdf-checkpoint" });
    expect(checkpoint?.solutionViewed).toBe(true); expect(checkpoint?.status).toBe("started");
  });
  it("keeps pre-answer help monotonic and ordinary post-answer checking unassisted", async () => {
    const queue = await RevisionQueueModel.create({ userId: identity.userId, entityType: "problem", entityId: problemId, dueAt: new Date(), source: "manual", state: "due" });
    await recordReviewHelp(identity.userId, String(queue._id), 1); await commitReviewEvidence(identity.userId, String(queue._id), "Original", "partial"); await commitReviewEvidence(identity.userId, String(queue._id), "Rewrite", "yes");
    expect((await getReviewEvidence(identity.userId, String(queue._id))).preAnswerHelp).toBe(true);
    const other = await RevisionQueueModel.create({ userId: identity.userId, entityType: "topic", entityId: new Types.ObjectId(), dueAt: new Date(), source: "manual" });
    await commitReviewEvidence(identity.userId, String(other._id), "Committed", "yes"); await recordReviewHelp(identity.userId, String(other._id), 1); expect((await getReviewEvidence(identity.userId, String(other._id))).preAnswerHelp).toBe(false);
  });
  it("keeps the first miss through feedback/retries and does not duplicate review outcomes", async () => {
    const { id } = await activate(); const queue = await RevisionQueueModel.create({ userId: identity.userId, entityType: "problem", entityId: problemId, dueAt: new Date(), source: "manual", state: "due" });
    const evidence = await commitReviewEvidence(identity.userId, String(queue._id), "Original miss", "no"); await readerData(identity.userId, await resolveNotebook(id));
    expect((await ReviewEvidenceModel.findById(evidence!._id))?.preAnswerHelp).toBe(false);
    const input = { userId: identity.userId, commandId: "full-pdf-review-duplicate", queueId: String(queue._id), reviewEvidenceId: String(evidence!._id), grade: 5 as const, confidence: 3, responseSeconds: 30 };
    expect((await executeReviewSubmission(input)).ok).toBe(true); expect((await executeReviewSubmission(input)).isDuplicate).toBe(true);
    expect(await RevisionHistoryModel.countDocuments({ commandId: input.commandId })).toBe(1); const history = await RevisionHistoryModel.findOne({ commandId: input.commandId }).lean(); expect(history?.grade).toBe(1); expect(history?.evidence.recallText).toBe("Original miss");
  });
});
