/** Disposable local QA, never the configured hosted database. Stop with Ctrl+C. */
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import bcrypt from "bcryptjs";
import { TopicModel, PatternModel, MissionModel, ProblemModel } from "../../src/features/content/models/content.model";
import { UserModel, UserProfileModel } from "../../src/features/identity/models/user.model";
import { RevisionQueueModel } from "../../src/features/intelligence/models/intelligence.model";
import { PracticeSessionModel } from "../../src/features/learning/models/practice-session.model";
import { NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel } from "../../src/features/notebooks/models/notebook.model";
import { ReviewEvidenceModel } from "../../src/features/learning/models/review-evidence.model";
import { importNotebook, activateNotebook } from "../../src/features/notebooks/services/publishing.service";
import { mappingSchema } from "../../src/features/notebooks/types";

async function main() {
  const production = process.argv.includes("--production");
  const localCatalog = process.argv.includes("--local-catalog");
  if (production && localCatalog) throw new Error("The private local catalog is development-only");
  const port = Number(process.env.NOTEBOOK_QA_PORT || 3210);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid QA port");
  const repl = await MongoMemoryReplSet.create({ binary: { systemBinary: process.env.MONGOMS_SYSTEM_BINARY }, replSet: { count: 1 } });
  process.env.MONGODB_URI = repl.getUri("field_notes_qa");
  process.env.NOTEBOOK_STORAGE = "local";
  process.env.NOTEBOOK_CATALOG = localCatalog ? "local" : "database";
  const secret = randomBytes(32).toString("hex");
  const password = randomBytes(16).toString("hex");
  process.env.AUTH_SECRET = secret;
  process.env.AUTH_URL = `http://localhost:${port}`;
  process.env.ADMIN_EMAILS = "notebook-admin@example.test";
  process.env.NOTEBOOK_QA_BUILD_DIR = production ? process.env.NOTEBOOK_QA_BUILD_DIR || ".notebooks/production-build" : localCatalog ? ".notebooks/next-local-qa" : ".notebooks/next-qa";
  if (production) process.env.NOTEBOOK_LOCAL_PERSISTENT = "true";
  await mongoose.connect(process.env.MONGODB_URI);
  const content = JSON.parse(await readFile(".notebooks/qa-content.json", "utf8"));
  for (const [key, model] of [["topics", TopicModel], ["patterns", PatternModel], ["missions", MissionModel], ["problems", ProblemModel]] as const) await model.insertMany(content[key]);
  const user = await UserModel.create({ email: "notebook-learner@example.test", name: "Notebook QA Learner", passwordHash: await bcrypt.hash(password, 10), role: "student", status: "active" });
  await UserModel.create({ email: "notebook-admin@example.test", name: "Notebook QA Editor", passwordHash: await bcrypt.hash(password, 10), role: "admin", status: "active" });
  await UserProfileModel.create({ userId: user._id, onboardingCompletedAt: new Date(), onboarding: { status: "completed" } });
  const problem = await ProblemModel.findOne({ slug: "two-sum" });
  const queue = await RevisionQueueModel.create({ userId: user._id, entityType: "problem", entityId: problem!._id, dueAt: new Date(), source: "manual", state: "due" });
  for (const model of [NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel, ReviewEvidenceModel, RevisionQueueModel, PracticeSessionModel]) await model.createIndexes();
  const mapping = mappingSchema.parse(JSON.parse(await readFile("content/notebooks/mappings.json", "utf8")));
  for (const notebook of mapping.notebooks.filter(n => !n.internal && !localCatalog)) {
    try { await access(path.join(".notebooks/documents", notebook.id, notebook.sourceHash, "original.pdf")); }
    catch { console.info(`Awaiting prepare: ${notebook.id}`); continue; }
    const result = await importNotebook(notebook);
    if (!result.failures?.length) await activateNotebook(notebook.id, result.version);
    else console.info(notebook.id, result.failures);
  }
  await mkdir(".notebooks", { recursive: true });
  await writeFile(".notebooks/qa-state.json", JSON.stringify({ userId: String(user._id), password, secret, queueId: String(queue._id), uri: process.env.MONGODB_URI }));
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", production ? "start" : "dev", "-p", String(port)], {
    env: { ...process.env, NODE_ENV: production ? "production" : "development", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GITHUB_ID: "", GITHUB_SECRET: "" }, stdio: "inherit", windowsHide: true,
  });
  let stopping = false;
  const cleanup = async () => { if (stopping) return; stopping = true; child.kill(); await mongoose.disconnect(); await repl.stop(); process.exit(0); };
  process.on("SIGINT", cleanup); process.on("SIGTERM", cleanup);
  child.on("exit", () => { void cleanup(); });
}
main().catch(error => { console.error(error instanceof Error ? error.message : "QA failed"); process.exit(1); });
