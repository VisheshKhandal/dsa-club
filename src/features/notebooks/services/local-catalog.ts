import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { notebookSchema } from "../types";
import type { ResolvedNotebook } from "../models/notebook.model";
export const entrySchema = z.object({ resourceKey: z.string(), version: z.string(), sourceHash: z.string(), mappingHash: z.string(),
  status: z.literal("ready"), mapping: notebookSchema, assetKey: z.string(), failures: z.array(z.string()).length(0), unresolvedLinks: z.array(z.string()) });
export const localCatalogSchema = z.object({ schemaVersion: z.literal(2), activatedAt: z.string(), entries: z.array(entrySchema) });
export type LocalCatalog = z.infer<typeof localCatalogSchema>;
export function localCatalogRoot() { return path.resolve(process.env.NOTEBOOK_CATALOG_ROOT || ".notebooks/full-pdf-catalog"); }
export function stableNotebookId(key: string) { return createHash("sha256").update("dsa-club-notebook:" + key + "/document").digest("hex").slice(0, 24); }
export async function readLocalCatalog(): Promise<LocalCatalog | null> {
  if (process.env.NODE_ENV !== "development" || process.env.NOTEBOOK_CATALOG === "database") return null;
  try { return localCatalogSchema.parse(JSON.parse(await readFile(path.join(localCatalogRoot(), "active.json"), "utf8"))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw new Error("LOCAL_CATALOG_UNAVAILABLE"); }
}
export function localCatalogNotebooks(catalog: LocalCatalog): ResolvedNotebook[] {
  return catalog.entries.filter(v => !v.mapping.internal && v.mapping.status === "published").map(version => ({ id: stableNotebookId(version.resourceKey), resource: version.mapping, version }));
}
