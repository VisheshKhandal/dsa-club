import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { mappingSchema } from "../types";
import { localCatalogRoot, localCatalogSchema, type LocalCatalog } from "./local-catalog";
import { mappingVersion, validateNotebook } from "./publishing.service";
async function readActive() { try { return await readFile(path.join(localCatalogRoot(), "active.json"), "utf8"); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; } }
async function replaceActive(contents: string) {
  const root = localCatalogRoot(); await mkdir(root, { recursive: true });
  const temporary = path.join(root, randomUUID() + ".tmp"); await writeFile(temporary, contents); await rename(temporary, path.join(root, "active.json"));
}
export async function publishLocalCatalog(input: unknown) {
  const mapping = mappingSchema.parse(input), entries: LocalCatalog["entries"] = [];
  for (const notebook of mapping.notebooks.filter(n => !n.internal && n.status === "published")) {
    const report = await validateNotebook(notebook); if (report.failures.length) throw new Error(notebook.id + ": " + report.failures.join("; "));
    entries.push({ resourceKey: notebook.id, ...mappingVersion(notebook), sourceHash: notebook.sourceHash, status: "ready", mapping: notebook,
      assetKey: notebook.id + "/" + notebook.sourceHash + "/original.pdf", ...report });
  }
  if (!entries.length) throw new Error("NO_PUBLISHED_DOCUMENTS");
  const previous = await readActive();
  if (previous && localCatalogSchema.parse(JSON.parse(previous)).entries.map(e => e.version).join("|") === entries.map(e => e.version).join("|")) return { skipped: true, notebooks: entries.length };
  const root = localCatalogRoot(); await mkdir(root, { recursive: true });
  const contents = JSON.stringify({ schemaVersion: 2, activatedAt: new Date().toISOString(), entries }, null, 2);
  await writeFile(path.join(root, randomUUID() + ".json"), contents, { flag: "wx" });
  if (previous) await writeFile(path.join(root, "previous.json"), previous); await replaceActive(contents);
  return { skipped: false, notebooks: entries.length, completePages: entries.reduce((n, e) => n + e.mapping.pageCount, 0) };
}
export async function rollbackLocalCatalog() {
  const root = localCatalogRoot(), previous = await readFile(path.join(root, "previous.json"), "utf8");
  const catalog = localCatalogSchema.parse(JSON.parse(previous));
  for (const entry of catalog.entries) if ((await validateNotebook(entry.mapping)).failures.length) throw new Error("ROLLBACK_ASSETS_UNAVAILABLE");
  const current = await readActive(); await replaceActive(previous); if (current) await writeFile(path.join(root, "previous.json"), current);
}
export async function retireLocalCatalog() {
  const current = await readActive(); if (current) await writeFile(path.join(localCatalogRoot(), "previous.json"), current);
  await replaceActive(JSON.stringify({ schemaVersion: 2, activatedAt: new Date().toISOString(), entries: [] }));
}
