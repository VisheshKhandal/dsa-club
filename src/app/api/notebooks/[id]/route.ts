import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { authorizeNotebook, readerData, recordNotebookExposure, startNotebookPractice, PRIVATE_HEADERS } from "@/features/notebooks/services/notebook.service";
import { parseByteRange, readPdfBytes } from "@/features/notebooks/services/storage";
import { NotebookReadingStateModel } from "@/features/notebooks/models/notebook.model";
import { BookmarkModel } from "@/features/learning/models/learning.model";
import { notebookError, requireSameOrigin } from "@/features/notebooks/services/http";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { userId } = await requireAuth(), { id } = await context.params;
    const mode = new URL(request.url).searchParams.get("mode") || "reader";
    const r = await authorizeNotebook(userId, id, mode === "download");
    if (mode === "reader") return NextResponse.json(await readerData(userId, r), { headers: PRIVATE_HEADERS });
    if (mode !== "pdf" && mode !== "download") throw new Error("NOT_FOUND");
    let range: ReturnType<typeof parseByteRange>;
    try { range = parseByteRange(request.headers.get("range"), r.resource.bytes); }
    catch { return new NextResponse(null, { status: 416, headers: { ...PRIVATE_HEADERS, "Content-Range": "bytes */" + r.resource.bytes } }); }
    await recordNotebookExposure(userId, r);
    const bytes = await readPdfBytes(r.version.assetKey, r.resource.bytes, range);
    return new NextResponse(new Uint8Array(bytes), { status: range ? 206 : 200, headers: { ...PRIVATE_HEADERS,
      "Content-Type": "application/pdf", "Content-Length": String(bytes.length), "Accept-Ranges": "bytes",
      "Content-Disposition": (mode === "download" ? "attachment" : "inline") + '; filename="' + r.resource.id + '.pdf"',
      ...(range ? { "Content-Range": "bytes " + range.start + "-" + range.end + "/" + r.resource.bytes } : {}) } });
  } catch (error) { return notebookError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    requireSameOrigin(request);
    const { userId } = await requireAuth(), { id } = await context.params, r = await authorizeNotebook(userId, id);
    const payload = await request.json();
    if (payload?.action === "practice") {
      const input = z.object({ action: z.literal("practice"), url: z.string().url() }).parse(payload);
      return NextResponse.json(await startNotebookPractice(userId, r, input.url), { headers: PRIVATE_HEADERS });
    }
    const input = z.object({ page: z.number().int().min(1).max(r.resource.pageCount), brightness: z.number().min(0.55).max(1.15),
      bookmarked: z.boolean().optional(), savedPages: z.array(z.number().int().min(1).max(r.resource.pageCount)).max(200).optional() }).parse(payload);
    await NotebookReadingStateModel.updateOne({ userId, sliceId: r.id }, { $set: { page: input.page, brightness: input.brightness, version: r.version.version,
      ...(input.savedPages ? { savedPages: [...new Set(input.savedPages)].sort((a, b) => a - b) } : {}) } }, { upsert: true });
    if (input.bookmarked !== undefined) {
      const bookmark = { userId, entityType: "resource", entityId: r.id };
      if (input.bookmarked) await BookmarkModel.updateOne(bookmark, { $setOnInsert: bookmark }, { upsert: true });
      await BookmarkModel.deleteMany({ userId, entityType: "resource", entityId: { $in: input.bookmarked ? r.resource.legacyIds : [r.id, ...r.resource.legacyIds] } });
    }
    return NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
