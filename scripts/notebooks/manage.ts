import { readFile, mkdir, writeFile, rename, realpath } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import mongoose from "mongoose";
import { mappingSchema, validateDocument, type NotebookMapping } from "../../src/features/notebooks/types";
import { importNotebook, activateNotebook, rollbackNotebook, retireNotebook, retryNotebook } from "../../src/features/notebooks/services/publishing.service";
import { NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel } from "../../src/features/notebooks/models/notebook.model";
import { ReviewEvidenceModel } from "../../src/features/learning/models/review-evidence.model";
import { configureCloudinary, storageRoot } from "../../src/features/notebooks/services/storage";
import { connectToDatabase } from "../../src/lib/db/mongodb";
import { publishLocalCatalog, rollbackLocalCatalog, retireLocalCatalog } from "../../src/features/notebooks/services/local-publishing.service";
async function mappings() { return mappingSchema.parse(JSON.parse(await readFile("content/notebooks/mappings.json", "utf8"))); }
async function prepare(n: NotebookMapping) {
  if (validateDocument(n).length) throw new Error(n.id + ": invalid mapping");
  const inventory = JSON.parse(await readFile("content/notebooks/inventory.json", "utf8")) as { documents: { sha256: string; pages: number; bytes: number; internal: boolean }[] };
  const entry = inventory.documents.find(d => d.sha256 === n.sourceHash && !d.internal);
  if (!entry || entry.pages !== n.pageCount || entry.bytes !== n.bytes) throw new Error(n.id + ": page/size inventory mismatch; run inventory and review the catalog first");
  const archive = await realpath("sources/notebooks"), source = await realpath(n.source);
  if (!source.startsWith(archive + path.sep)) throw new Error("Invalid source archive path");
  const bytes = await readFile(source);
  if (createHash("sha256").update(bytes).digest("hex") !== n.sourceHash || bytes.length !== n.bytes) throw new Error(n.id + ": source version changed; update mapping explicitly");
  const directory = path.join(storageRoot(), n.id, n.sourceHash), target = path.join(directory, "original.pdf");
  await mkdir(directory, { recursive: true });
  try { const existing = await readFile(target); if (createHash("sha256").update(existing).digest("hex") !== n.sourceHash) throw new Error("IMMUTABLE_VERSION_CONFLICT"); console.info("Unchanged original: " + n.id); return; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  const temporary = path.join(directory, randomUUID() + ".tmp"); await writeFile(temporary, bytes, { flag: "wx" }); await rename(temporary, target);
  console.info("Prepared complete PDF: " + n.id + " (" + n.pageCount + " pages)");
}
async function main() {
  const [command, id, version] = process.argv.slice(2);
  if (command === "prepare") { for (const n of (await mappings()).notebooks.filter(n => !n.internal && (!id || n.id === id))) await prepare(n); return; }
  if (command === "local-rollback") { await connectToDatabase(); await rollbackLocalCatalog(); console.info("Previous full-PDF catalog restored locally."); return; }
  if (command === "local-retire") { await retireLocalCatalog(); console.info("Local catalog retired."); return; }
  if (command === "upload") {
    if (!id || !/^[a-z0-9-]+$/.test(id) || !version || !/^[a-f0-9]{64}$/.test(version) || !process.argv.includes("--confirm-external-publish")) throw new Error("Upload requires id sourceHash --confirm-external-publish");
    await configureCloudinary().uploader.upload(path.join(storageRoot(), id, version, "original.pdf"), { resource_type: "raw", type: "authenticated",
      public_id: "dsa-club-notebooks/" + id + "/" + version + "/original.pdf", overwrite: false, unique_filename: false });
    console.info("Uploaded protected original PDF: " + id); return;
  }
  await connectToDatabase();
  if (command === "local-publish") { console.info(await publishLocalCatalog(await mappings())); console.info("Activated complete PDFs for normal next dev. No hosted publishing."); }
  else if (command === "indexes") { for (const model of [NotebookResourceModel, NotebookVersionModel, NotebookDocumentModel, NotebookReadingStateModel, ReviewEvidenceModel]) await model.createIndexes(); }
  else if (command === "import") { for (const n of (await mappings()).notebooks.filter(n => !n.internal && (!id || n.id === id))) console.info(n.id, await importNotebook(n)); }
  else if (command === "publish" && id && version) await activateNotebook(id, version);
  else if (command === "rollback" && id) await rollbackNotebook(id);
  else if (command === "retire" && id) await retireNotebook(id);
  else if (command === "retry" && id && version) console.info(await retryNotebook(id, version));
  else if (command === "list") console.info(await NotebookVersionModel.find().select("resourceKey version status failures unresolvedLinks publishedAt").lean());
  else throw new Error("Commands: prepare [id] | local-publish | local-rollback | local-retire | indexes | import [id] | publish id version | list | rollback id | retire id | retry id version | upload id hash --confirm-external-publish");
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Notebook command failed"); process.exitCode = 1; }).finally(() => mongoose.disconnect());
