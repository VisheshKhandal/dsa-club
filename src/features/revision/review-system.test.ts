import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { UserModel } from "@/features/identity/models/user.model";
import { TopicModel, PatternModel, ProblemModel, MissionModel } from "@/features/content/models/content.model";
import { RevisionQueueModel, RevisionHistoryModel } from "@/features/intelligence/models/intelligence.model";
import { LearningCommandModel } from "@/features/learning/models/learning-command.model";
import { ReviewEvidenceModel } from "@/features/learning/models/review-evidence.model";
import { ReviewSessionModel } from "./models/review-session.model";
import { PlanModel } from "@/features/intelligence/models/plan.model";
import { PlanDayModel } from "@/features/intelligence/models/plan-day.model";
import { PlanTaskModel } from "@/features/intelligence/models/plan-task.model";
import { getReviewOverview } from "./services/review-selection.service";
import { startReviewSession, readReviewSession, actOnReviewSession } from "./services/review-session.service";
import { getReviewHistory } from "./services/review-history.service";
import { reviewDueFilter, selectReviewBatch } from "./services/review-policy";
import { nextReviewDay } from "./services/review-time";
import { evaluateTaskCompletion } from "@/features/intelligence/services/completion-evaluator";
import type { ReviewCandidate } from "./types";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/auth-guard", () => ({ requireUserId: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: vi.fn(fn => fn) }));
let repl: MongoMemoryReplSet, uid: string, arrays: Types.ObjectId;
async function due(type = "topic", slug = "arrays") {
  let entity;
  if (type === "topic") entity = await TopicModel.findOne({ slug });
  else entity = await PatternModel.create({ slug, name: slug, topicId: arrays, description: "Reference", difficulty: "easy", isPublished: true });
  return RevisionQueueModel.create({ userId: uid, entityType: type, entityId: entity._id, source: "manual", dueAt: new Date(Date.now() - 86400000), state: "scheduled" });
}
async function begin() { await due(); const id = await startReviewSession(uid); return { id, data: await readReviewSession(uid, id) }; }
async function commit(id: string, attemptId: string, response = "Indexed access takes O(1); inserting at the front shifts n elements and takes O(n).") {
  return actOnReviewSession(uid, id, { action: "commit", attemptId, response });
}

describe("Review engine with real replica-set transactions", () => {
  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }, replSet: { count: 1 } });
    process.env.MONGODB_URI = repl.getUri(); await mongoose.connect(process.env.MONGODB_URI);
    for (const model of Object.values(mongoose.models)) await model.createIndexes();
  }, 120000);
  afterAll(async () => { await mongoose.disconnect(); await repl?.stop(); });
  beforeEach(async () => {
    for (const collection of Object.values(mongoose.connection.collections)) await collection.deleteMany({});
    const user = await UserModel.create({ name: "Review learner", email: "review@example.test", timezone: "Asia/Kolkata" }); uid = String(user._id);
    const topic = await TopicModel.create({ slug: "arrays", name: "Arrays", description: "Arrays", order: 1, difficulty: "easy", estimatedMinutes: 30, isPublished: true }); arrays = topic._id;
  });
  it("gives a new learner an honest empty state", async () => {
    const o = await getReviewOverview(uid); expect(o.totalDue).toBe(0); expect(o.hasLearned).toBe(false); expect(o.selected).toEqual([]);
  });
  it("counts all due units, respects snooze and distinguishes unsupported content", async () => {
    await due(); const other = await TopicModel.create({ slug: "trees", name: "Trees", description: "Trees", order: 2, difficulty: "easy", estimatedMinutes: 30, isPublished: false });
    await RevisionQueueModel.create({ userId: uid, entityType: "topic", entityId: other._id, source: "manual", dueAt: new Date(0) });
    const hidden = await due("pattern", "kadane"); hidden.snoozedUntil = new Date(Date.now() + 86400000); await hidden.save();
    const o = await getReviewOverview(uid); expect(o.totalDue).toBe(2); expect(o.awaitingContent).toBe(1); expect(o.selectedCount).toBe(1);
    expect(o.selected[0].minutes).toBe(3); expect((await getReviewOverview(uid, 2)).selectedCount).toBe(0);
  });
  it("deduplicates objectives and resumes a frozen session across concurrent starts", async () => {
    await due("pattern", "kadane"); await due("pattern", "kadanes-algorithm");
    expect((await getReviewOverview(uid)).selectedCount).toBe(1);
    const ids = await Promise.all([startReviewSession(uid), startReviewSession(uid)]); expect(ids[0]).toBe(ids[1]);
    expect(await ReviewSessionModel.countDocuments({ open: true })).toBe(1);
  });
  it("persists drafts and pause/resume; rejects stale draft writes", async () => {
    const { id, data } = await begin(); const a = data.current!.id;
    await actOnReviewSession(uid, id, { action: "draft", attemptId: a, response: "Working on my explanation", version: 0 });
    await expect(actOnReviewSession(uid, id, { action: "draft", attemptId: a, response: "Stale tab", version: 0 })).rejects.toThrow();
    await actOnReviewSession(uid, id, { action: "pause" }); expect((await readReviewSession(uid, id)).current!.draft).toBe("Working on my explanation");
    await actOnReviewSession(uid, id, { action: "resume" }); expect((await readReviewSession(uid, id)).status).toBe("active");
  });
  it("withholds answer keys and feedback until a meaningful answer is committed", async () => {
    const { id, data } = await begin(); expect(data.current!.feedback).toBeNull(); expect(JSON.stringify(data)).not.toContain("base +");
    await expect(commit(id, data.current!.id, "")).rejects.toThrow();
    const result = await commit(id, data.current!.id); expect(result.current!.feedback!.explanation).toContain("O(1)");
    expect(result.current!.assisted).toBe(false);
    const duplicate = await commit(id, data.current!.id, "Different answer after feedback"); expect(duplicate.current!.response).toBe(result.current!.response);
  });
  it("serializes hint exposure and records assistance without penalizing ordinary feedback", async () => {
    const { id, data } = await begin(); const a = data.current!.id;
    await actOnReviewSession(uid, id, { action: "hint", attemptId: a }); await commit(id, a);
    await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 });
    const h = await RevisionHistoryModel.findOne({ userId: uid }); expect(h.evidence.assisted).toBe(true); expect(h.nextIntervalDays).toBe(1);
    expect((await readReviewSession(uid, id)).items[0].result!.assisted).toBe(true);
  });
  it("atomically saves history, schedule, receipt, and recap exactly once on retries", async () => {
    const { id, data } = await begin(); const a = data.current!.id; await commit(id, a);
    const results = await Promise.allSettled([actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 }), actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 })]);
    expect(results.every(r => r.status === "fulfilled")).toBe(true);
    const recap = await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 5 });
    expect(recap.status).toBe("completed"); expect(recap.items[0].result!.grade).toBe(4);
    expect(await RevisionHistoryModel.countDocuments({ userId: uid })).toBe(1); expect(await LearningCommandModel.countDocuments({ userId: uid })).toBe(1);
    expect((await ReviewEvidenceModel.findById(a)).receipt.reviewEffect.dueAt).toBe(recap.items[0].result!.dueAt);
    expect((await RevisionQueueModel.findById(data.current!.queueId)).version).toBe(2);
    const history = await getReviewHistory(uid); expect(history.items[0].evaluation).toBe("self_assessed"); expect(history.items[0].assisted).toBe(false);
  });
  it("preserves an original miss after a learning retry", async () => {
    const { id, data } = await begin(); const a = data.current!.id;
    await actOnReviewSession(uid, id, { action: "commit", attemptId: a, dontRemember: true });
    await actOnReviewSession(uid, id, { action: "retry", attemptId: a, response: "Now I understand the correct explanation" });
    await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 5 });
    const h = await RevisionHistoryModel.findOne({ userId: uid }); expect(h.grade).toBe(0); expect(h.evidence.retryText).toContain("correct explanation");
  });
  it("keeps skipped schedules pending", async () => {
    const { id, data } = await begin(); const before = await RevisionQueueModel.findById(data.current!.queueId).lean();
    await actOnReviewSession(uid, id, { action: "skip", attemptId: data.current!.id });
    expect(await RevisionHistoryModel.countDocuments()).toBe(0); const after = await RevisionQueueModel.findById(before._id).lean();
    expect(after.dueAt).toEqual(before.dueAt); expect(after.version).toBe(before.version);
  });
  it("grades reviewed choices on the server without accepting a higher client rating", async () => {
    await TopicModel.create({ slug: "binary-search", name: "Binary search", description: "Search", order: 2, difficulty: "easy", estimatedMinutes: 30, isPublished: true });
    await due("topic", "binary-search"); const id = await startReviewSession(uid); const data = await readReviewSession(uid, id), a = data.current!.id;
    expect(data.current!.prompt).not.toHaveProperty("correctOption");
    await commit(id, a, "b"); await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 5 });
    expect((await RevisionHistoryModel.findOne()).grade).toBe(1); expect((await getReviewHistory(uid)).items[0].evaluation).toBe("rubric");
  });
  it("blocks access from another user and an older epoch", async () => {
    const { id } = await begin(); const other = await UserModel.create({ name: "Other", email: "other@example.test" });
    await expect(readReviewSession(String(other._id), id)).rejects.toThrow();
    await UserModel.updateOne({ _id: uid }, { $inc: { learningEpoch: 1 } }); await expect(readReviewSession(uid, id)).rejects.toThrow();
  });
  it("attributes a mission review to its real topic", async () => {
    const pattern = await PatternModel.create({ slug: "two-pointers", name: "Two pointers", topicId: arrays, description: "Pointers", difficulty: "easy", isPublished: true });
    const mission = await MissionModel.create({ slug: "pointer-mission", title: "Pointer mission", topicId: arrays, patternId: pattern._id, description: "Learn", estimatedMinutes: 30, difficulty: "easy", isPublished: true });
    await RevisionQueueModel.create({ userId: uid, entityType: "mission", entityId: mission._id, dueAt: new Date(0), source: "mission" });
    const id = await startReviewSession(uid), a = (await readReviewSession(uid, id)).current!.id;
    await commit(id, a); await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 });
    const event = await mongoose.connection.collection("learningevents").findOne({ userId: new Types.ObjectId(uid), eventType: "review_completed" });
    expect(String(event!.topicId)).toBe(String(arrays));
  });
  it.each(["perform_review", "demonstrate_recall"] as const)("reconciles %s without mistaking guided recall for independence", async requirement => {
    const q = await due();
    const plan = await PlanModel.create({ userId: uid, source: "starter", goal: "foundation", experienceLevel: "beginner", language: "cpp", dailyMinutes: 30,
      totalDays: 1, startDate: new Date(), timezone: "Asia/Kolkata", snapshots: { plannerVersion: "test", curriculumVersion: "test", inputSnapshot: { language: "cpp" }, availabilitySnapshot: { status: "ready" } } });
    const day = await PlanDayModel.create({ planId: plan._id, userId: uid, dayIndex: 1, dateKey: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
      status: "available", phase: "review", title: "Review", focus: "Arrays", topicId: arrays, topicSlug: "arrays", topicName: "Arrays", targetMinutes: 15 });
    const task = await PlanTaskModel.create({ planId: plan._id, planDayId: day._id, userId: uid, dayIndex: 1, taskKey: "review-arrays", title: "Review arrays", phase: "revise", entityType: "revision", entityId: q.entityId, estimatedMinutes: 6, completionRequirement: requirement });
    const id = await startReviewSession(uid), a = (await readReviewSession(uid, id)).current!.id;
    expect((await getReviewOverview(uid)).budgetMinutes).toBe(6);
    await actOnReviewSession(uid, id, { action: "hint", attemptId: a }); await commit(id, a);
    await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 });
    expect((await PlanTaskModel.findById(task._id)).status).toBe(requirement === "perform_review" ? "completed" : "in_progress");
  });
  it("keeps large backlogs honest without sending them all to the client", async () => {
    await due();
    const docs = Array.from({ length: 49 }, (_, i) => ({ userId: uid, entityType: "problem", entityId: new Types.ObjectId(), source: "manual", dueAt: new Date(i), state: "due" }));
    await RevisionQueueModel.insertMany(docs);
    const overview = await getReviewOverview(uid); expect(overview.totalDue).toBe(50); expect(overview.awaitingContent).toBe(49);
    expect(overview.backlog).toHaveLength(40); expect(overview.backlogCursor).not.toBeNull(); expect(overview.selectedCount).toBe(1);
  });
  it("preserves committed evidence when its source is retired during a session", async () => {
    const { id, data } = await begin(), a = data.current!.id; await commit(id, a);
    await RevisionQueueModel.updateOne({ _id: data.current!.queueId }, { $set: { state: "retired" } });
    expect((await readReviewSession(uid, id)).current!.unavailable).toBe(true);
    await actOnReviewSession(uid, id, { action: "skip", attemptId: a });
    expect((await ReviewEvidenceModel.findById(a)).recallText).toContain("Indexed access"); expect(await RevisionHistoryModel.countDocuments()).toBe(0);
  });
  it("does not treat an incidental queue edit as a new clean opportunity", async () => {
    const { id, data } = await begin(), a = data.current!.id;
    await actOnReviewSession(uid, id, { action: "hint", attemptId: a });
    await RevisionQueueModel.updateOne({ _id: data.current!.queueId }, { $inc: { version: 1 }, $set: { priority: 70 } });
    await commit(id, a); await actOnReviewSession(uid, id, { action: "finalize", attemptId: a, rating: 4 });
    expect((await RevisionHistoryModel.findOne()).evidence.assisted).toBe(true);
  });
  it("universally synthesizes rich prompts for unmapped published topics, patterns, and problems", async () => {
    const unmappedTopic = await TopicModel.create({
      slug: "graphs",
      name: "Graphs",
      description: "Graph representation via adjacency lists and matrices.",
      order: 10,
      difficulty: "medium",
      estimatedMinutes: 45,
      isPublished: true,
    });
    const unmappedPattern = await PatternModel.create({
      slug: "topological-sort",
      name: "Topological Sort",
      topicId: unmappedTopic._id,
      description: "Linear ordering of vertices in a DAG.",
      whenToUse: "Dependency resolution or cycle detection in directed graphs.",
      mentalModel: "Indegree counting with queue-based peeling.",
      signalKeywords: ["dependencies", "course schedule", "order of execution"],
      difficulty: "medium",
      isPublished: true,
    });
    const unmappedProblem = await ProblemModel.create({
      slug: "course-schedule-ii",
      title: "Course Schedule II",
      summary: "Return the ordering of courses you should take to finish all courses.",
      thinkingDirection: "Build adjacency list and track in-degrees for BFS Kahn's algorithm.",
      dryRunPrompt: "Trace in-degrees for 4 courses with pairs [[1,0],[2,0],[3,1],[3,2]].",
      commonMistakes: ["Failing to detect directed cycles"],
      source: "leetcode",
      sourceUrl: "https://leetcode.com/problems/course-schedule-ii/",
      topicIds: [unmappedTopic._id],
      patternIds: [unmappedPattern._id],
      difficulty: "medium",
      estimatedMinutes: 25,
      isPublished: true,
    });

    const qTopic = await RevisionQueueModel.create({ userId: uid, entityType: "topic", entityId: unmappedTopic._id, source: "manual", dueAt: new Date(0) });
    const qPattern = await RevisionQueueModel.create({ userId: uid, entityType: "pattern", entityId: unmappedPattern._id, source: "manual", dueAt: new Date(0) });
    const qProblem = await RevisionQueueModel.create({ userId: uid, entityType: "problem", entityId: unmappedProblem._id, source: "manual", dueAt: new Date(0) });

    const overview = await getReviewOverview(uid, 30);
    expect(overview.totalDue).toBe(3);
    expect(overview.awaitingContent).toBe(0);
    expect(overview.actionableDue).toBe(3);

    const candidateTopic = overview.backlog.find(c => c.id === String(qTopic._id));
    const candidatePattern = overview.backlog.find(c => c.id === String(qPattern._id));
    const candidateProblem = overview.backlog.find(c => c.id === String(qProblem._id));

    expect(candidateTopic?.available).toBe(true);
    expect(candidateTopic?.title).toContain("Graphs");

    expect(candidatePattern?.available).toBe(true);
    expect(candidatePattern?.title).toContain("Topological Sort");

    expect(candidateProblem?.available).toBe(true);
    expect(candidateProblem?.title).toContain("Course Schedule II");

    const sessionId = await startReviewSession(uid, undefined, String(qProblem._id));
    const session = await readReviewSession(uid, sessionId);

    expect(session.current).not.toBeNull();
    expect(session.current?.prompt.title).toContain("Course Schedule II");
    expect(session.current?.prompt.question).toContain("Trace in-degrees");

    await actOnReviewSession(uid, sessionId, { action: "commit", attemptId: session.current!.id, response: "Build graph with in-degrees, queue nodes with 0 in-degree, peel vertices into result array." });
    const committedSession = await readReviewSession(uid, sessionId);

    expect(committedSession.current?.committed).toBe(true);
    expect(committedSession.current?.feedback?.explanation).toContain("Kahn's algorithm");
    expect(committedSession.current?.feedback?.criteria).toHaveLength(3);

    await actOnReviewSession(uid, sessionId, { action: "finalize", attemptId: session.current!.id, rating: 4 });
    const finalizedSession = await readReviewSession(uid, sessionId);
    expect(finalizedSession.status).toBe("completed");
    expect(finalizedSession.items[0].result?.grade).toBe(4);
  });
});

describe("Review policy", () => {
  it("uses learner-local dates across DST and Indian midnight", () => {
    expect(nextReviewDay(new Date("2026-11-02T22:00:00Z"), 1, "Asia/Kolkata").toISOString()).toBe("2026-11-03T18:30:00.000Z");
    expect(nextReviewDay(new Date("2026-03-08T04:00:00Z"), 2, "America/New_York").toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });
  it("distinguishes performing review from unaided recall", () => {
    expect(evaluateTaskCompletion("perform_review", { grade: 0, isReviewCompleted: true }).qualifies).toBe(true);
    expect(evaluateTaskCompletion("demonstrate_recall", { grade: 5, assisted: true }).qualifies).toBe(false);
    expect(evaluateTaskCompletion("demonstrate_recall", { grade: 4 }).qualifies).toBe(true);
  });
  it("balances diversity, relative aging, and a bounded budget", () => {
    const make = (id: string, topicSlug: string, days: number): ReviewCandidate => ({ id, entityId: id, entityType: "topic", sourceTitle: id, sourceSlug: id, topicSlug, objectiveKey: id, title: id, minutes: 3, dueAt: new Date(Date.now() - days * 86400000).toISOString(), intervalDays: 1, priority: 50, reason: "Due", repair: false, required: false, available: true });
    const r = selectReviewBatch([make("old", "arrays", 30), make("same", "arrays", 20), make("other", "hashing", 5)], 6);
    expect(r.selected.map(c => c.id)).toEqual(["old", "other"]); expect(r.minutes).toBe(6);
    expect(reviewDueFilter("user")).toHaveProperty("$or");
  });
});
