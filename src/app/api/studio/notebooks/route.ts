import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/rbac";
import { connectToDatabase } from "@/lib/db/mongodb";
import { NotebookResourceModel, NotebookVersionModel } from "@/features/notebooks/models/notebook.model";
import { activateNotebook, rollbackNotebook, retireNotebook, retryNotebook } from "@/features/notebooks/services/publishing.service";
import { PRIVATE_HEADERS } from "@/features/notebooks/services/notebook.service";
import { notebookError, requireSameOrigin } from "@/features/notebooks/services/http";
import { readLocalCatalog } from "@/features/notebooks/services/local-catalog";

export async function GET() {
  try {
    await requireAdmin(); await connectToDatabase();
    const local = await readLocalCatalog();
    if (local) return NextResponse.json({ mode: "local", versions: local.entries,
      resources: local.entries.map(v => ({ key: v.resourceKey, activeVersion: v.version, previousVersion: null })) }, { headers: PRIVATE_HEADERS });
    return NextResponse.json({ resources: await NotebookResourceModel.find().lean(), versions: await NotebookVersionModel.find({ "mapping.pageCount": { $exists: true } }).sort({ updatedAt: -1 }).lean() }, { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requireAdmin(); await connectToDatabase();
    if (await readLocalCatalog()) return NextResponse.json({ error: "Use the local-publish, local-rollback or local-retire CLI command for the development catalog." }, { status: 409, headers: PRIVATE_HEADERS });
    const input = z.object({ action: z.enum(["publish", "retire", "rollback", "retry"]), id: z.string().regex(/^[a-z0-9-]+$/), version: z.string().optional() }).parse(await request.json());
    if (input.action === "publish") await activateNotebook(input.id, z.string().min(1).parse(input.version));
    if (input.action === "retire") await retireNotebook(input.id);
    if (input.action === "rollback") await rollbackNotebook(input.id);
    if (input.action === "retry") await retryNotebook(input.id, z.string().min(1).parse(input.version));
    return NextResponse.json({ ok: true }, { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
