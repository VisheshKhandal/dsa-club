/** Dry-run by default. Never changes due dates, history, intervals, or existing objective mappings. */
import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { mkdir, writeFile } from "node:fs/promises";
import { connectToDatabase } from "../../src/lib/db/mongodb";
import { RevisionQueueModel } from "../../src/features/intelligence/models/intelligence.model";
import { ReviewSessionModel } from "../../src/features/revision/models/review-session.model";
import { ReviewEvidenceModel } from "../../src/features/learning/models/review-evidence.model";
import { resolveReviewSources } from "../../src/features/revision/services/review-selection.service";

async function main() {
  loadEnvConfig(process.cwd()); await connectToDatabase();
  const apply = process.argv.includes("--apply");
  const changes: { id: string; version: number; original: Record<string, unknown>; fields: Record<string, unknown> }[] = [];
  const cursor = RevisionQueueModel.find({ state: { $ne: "retired" } }).lean().cursor();
  let batch: Record<string, any>[] = [], scanned = 0, unmapped = 0;
  const inspect = async () => {
    const sources = await resolveReviewSources(batch);
    for (const q of batch) {
      scanned++;
      const prompt = sources.get(`${q.entityType}:${q.entityId}`)?.prompt;
      const fields: Record<string, unknown> = {};
      if (!q.objectiveKey && prompt) fields.objectiveKey = prompt.key;
      if (!q.reviewType) fields.reviewType = "spaced_retention"; // No guessed repair diagnosis.
      if (!prompt) unmapped++;
      if (Object.keys(fields).length) changes.push({ id: String(q._id), version: q.version ?? 1,
        original: { objectiveKey: q.objectiveKey ?? null, reviewType: q.reviewType ?? null }, fields });
    }
    batch = [];
  };
  for await (const q of cursor) { batch.push(q); if (batch.length === 200) await inspect(); }
  if (batch.length) await inspect();
  if (apply) {
    await mkdir(".notebooks", { recursive: true });
    const backup = `.notebooks/review-migration-${Date.now()}.json`;
    await writeFile(backup, JSON.stringify({ createdAt: new Date().toISOString(), changes }, null, 2));
    for (const change of changes) await RevisionQueueModel.updateOne({ _id: change.id, version: change.version }, { $set: change.fields });
    await ReviewSessionModel.createIndexes(); await ReviewEvidenceModel.createIndexes();
    console.info(`Applied additive mappings. Recovery snapshot: ${backup}`);
  }
  console.info(JSON.stringify({ mode: apply ? "apply" : "dry-run", scanned, changes: changes.length, awaitingContent: unmapped }));
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Migration failed"); process.exitCode = 1; }).finally(() => mongoose.disconnect());
