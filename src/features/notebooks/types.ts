import { z } from "zod";

export const associationSchema = z.object({ type: z.enum(["topic", "pattern", "mission", "problem"]), slug: z.string().min(1).max(160), stageKey: z.string().max(160).optional(),
  role: z.enum(["primary", "supporting", "shared"]).default("supporting"), startPage: z.number().int().positive().default(1), reason: z.string().default("") });
export const chapterSchema = z.object({ key: z.string(), title: z.string(), page: z.number().int().positive(), endPage: z.number().int().positive(), purpose: z.string(),
  description: z.string().default(""), recallPrompt: z.string().default("Explain the main invariant in your own words, then test it on a small example.") });
export const notebookSchema = z.object({ id: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(1), author: z.string(), language: z.string(),
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/), source: z.string(), pageCount: z.number().int().positive(), bytes: z.number().int().positive(),
  internal: z.boolean(), status: z.enum(["published", "draft", "retired"]), description: z.string(),
  associations: z.array(associationSchema), chapters: z.array(chapterSchema), problemUrls: z.array(z.string().url()).default([]),
  access: z.enum(["associated", "checkpoint_submit", "track_enrollment"]).default("associated"), allowDownload: z.boolean().default(false),
  layoutIssues: z.array(z.string()).default([]), legacyIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).default([]) });
export const mappingSchema = z.object({ schemaVersion: z.literal(2), notebooks: z.array(notebookSchema) });
export type NotebookMapping = z.infer<typeof notebookSchema>;
export type Association = z.infer<typeof associationSchema>;
export type NotebookSummary = { id: string; title: string; author: string; language: string; pages: number; bytes: number; description: string;
  role: "primary" | "supporting" | "shared"; startPage: number; reason: string };
export type ReaderData = NotebookSummary & { version: string; pdfUrl: string; allowDownload: boolean; chapters: NotebookMapping["chapters"]; layoutIssues: string[];
  position: { page: number; brightness: number; bookmarked: boolean; savedPages: number[] };
  problems: { url: string; title: string; href?: string; status?: string }[];
  context: { topics: { title: string; href: string }[]; patterns: { title: string; href: string }[]; missions: { title: string; href: string }[] } };
export function normalizeProblemUrl(value: string): string | null {
  try { const u = new URL(value); if (!["https:", "http:"].includes(u.protocol) || !["leetcode.com", "www.leetcode.com", "leetcode.cn", "www.leetcode.cn"].includes(u.hostname.toLowerCase())) return null;
    const match = u.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/|$)/i); return match ? `https://leetcode.com/problems/${match[1].toLowerCase()}/` : null;
  } catch { return null; }
}
export function restorePage(saved: number | undefined, start: number, end: number) { return saved && saved >= start && saved <= end ? saved : start; }
export function validateDocument(doc: NotebookMapping) {
  const failures: string[] = [];
  if (doc.internal || /audit/i.test(doc.id + " " + doc.source)) failures.push("Internal audit cannot be published");
  if (!doc.associations.length) failures.push("No curriculum association");
  if (doc.associations.some(a => a.startPage > doc.pageCount || (a.type === "mission" && !a.stageKey))) failures.push("Invalid contextual page or mission stage");
  if (doc.chapters.some(c => c.page > doc.pageCount || c.endPage > doc.pageCount || c.endPage < c.page)) failures.push("Chapter is outside the PDF");
  if (new Set(doc.chapters.map(c => c.key)).size !== doc.chapters.length) failures.push("Duplicate chapter key");
  if (!doc.source.startsWith("sources/notebooks/") || doc.source.split(/[\\/]/).includes("..") || !doc.source.endsWith(".pdf")) failures.push("Invalid original source path");
  return failures;
}
