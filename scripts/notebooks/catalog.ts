import { writeFile, mkdir } from "node:fs/promises";
import mongoose from "mongoose";
import { connectToDatabase } from "../../src/lib/db/mongodb";
import { TopicModel, PatternModel, MissionModel, ProblemModel } from "../../src/features/content/models/content.model";
async function main() {
  await connectToDatabase();
  const [topics, patterns, missions, problems] = await Promise.all([
    TopicModel.find({ isPublished: true }).select("slug name").lean(),
    PatternModel.find({ isPublished: true }).select("slug name").lean(),
    MissionModel.find({ isPublished: true }).select("slug title steps.key steps.kind").lean(),
    ProblemModel.find({ isPublished: true }).select("slug title source sourceUrl externalId").lean(),
  ]);
  await mkdir(".notebooks", { recursive: true });
  await writeFile(".notebooks/catalog.json", JSON.stringify({ topics, patterns, missions, problems }, null, 2));
  if (process.argv.includes("--qa-snapshot")) {
    const snapshot = { topics: await TopicModel.find({ isPublished: true }).lean(), patterns: await PatternModel.find({ isPublished: true }).lean(),
      missions: await MissionModel.find({ isPublished: true }).lean(), problems: await ProblemModel.find({ isPublished: true }).lean() };
    await writeFile(".notebooks/qa-content.json", JSON.stringify(snapshot));
  }
  console.info({ topics: topics.length, patterns: patterns.length, missions: missions.length, problems: problems.length });
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Catalog read failed"); process.exitCode = 1; }).finally(() => mongoose.disconnect());
