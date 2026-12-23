/** Read-only verification of complete PDFs and normal-localhost listings. */
import { randomBytes, createHash } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import mongoose from "mongoose";
import { encode } from "next-auth/jwt";
import { connectToDatabase } from "../../src/lib/db/mongodb";
import { TopicModel } from "../../src/features/content/models/content.model";
import { publishedNotebooks, notebookSummary } from "../../src/features/notebooks/services/notebook.service";
import { readNotebookAsset } from "../../src/features/notebooks/services/storage";
async function main() {
  if (process.argv.includes("--local")) Object.assign(process.env, { NODE_ENV: "development", NOTEBOOK_CATALOG: "local" });
  const argument = process.argv.find(a => a.startsWith("--url="))?.slice(6), url = argument ? new URL(argument) : null;
  if (url && (url.protocol !== "http:" || !["localhost","127.0.0.1"].includes(url.hostname))) throw new Error("Only local HTTP origins are supported");
  await connectToDatabase();
  const topics = await TopicModel.find({ isPublished: true }).select("slug name").sort({ order: 1 }).lean();
  const userId = randomBytes(12).toString("hex");
  const token = url ? await encode({ secret: process.env.AUTH_SECRET!, salt: "authjs.session-token", maxAge: 600, token: { sub: userId, email: "readonly-notebook-check@example.test", role: "student" } }) : "";
  const checked = new Set<string>(), rows = [];
  for (const topic of topics) {
    const context = { type: "topic" as const, slug: topic.slug, role: "supporting" as const, startPage: 1, reason: "" };
    const books = await publishedNotebooks(userId, context), failures: string[] = [];
    if (!books.length) failures.push("No original PDF attached");
    for (const book of books) if (!checked.has(book.id)) {
      const bytes = await readNotebookAsset(book.version.assetKey);
      if (bytes.length !== book.resource.bytes || createHash("sha256").update(bytes).digest("hex") !== book.resource.sourceHash || bytes.toString("ascii",0,5) !== "%PDF-") failures.push(book.resource.id + ": original mismatch");
      checked.add(book.id);
    }
    if (url) {
      const response = await fetch(new URL("/api/notebooks?type=topic&slug=" + topic.slug,url), { headers: { cookie: "authjs.session-token=" + token }, signal: AbortSignal.timeout(120000) });
      const data = await response.json();
      if (!response.ok || JSON.stringify((data.notebooks ?? []).map((n: {id:string})=>n.id)) !== JSON.stringify(books.map(n=>n.id)) || !response.headers.get("cache-control")?.includes("no-store")) failures.push("Authenticated HTTP listing mismatch");
    }
    const docs = books.map(n => notebookSummary(n, context));
    rows.push({ topic:topic.slug, notebooks:docs.map(n=>({id:n.id,title:n.title,role:n.role,pages:n.pages})), failures });
    console.info((failures.length ? "FAIL " : "PASS ") + topic.slug + ": " + docs.map(n=>n.title+" ["+n.pages+" pages, "+n.role+"]").join("; "));
  }
  await mkdir(".notebooks",{recursive:true}); await writeFile(".notebooks/topic-verification.json",JSON.stringify({topics:rows,verifiedOriginals:checked.size,httpVerified:Boolean(url),writesToDatabase:false},null,2));
  if (!rows.length || rows.some(r=>r.failures.length)) throw new Error("Full-PDF topic verification failed");
  console.info("Verified all " + rows.length + " topics and " + checked.size + " complete original PDFs. No database writes.");
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Verification failed");process.exitCode=1}).finally(()=>mongoose.disconnect());
