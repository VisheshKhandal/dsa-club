import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { associationSchema } from "@/features/notebooks/types";
import { publishedNotebooks, notebookSummary, PRIVATE_HEADERS } from "@/features/notebooks/services/notebook.service";
import { MissionModel } from "@/features/content/models/content.model";
import { connectToDatabase } from "@/lib/db/mongodb";
import { notebookError } from "@/features/notebooks/services/http";

export async function GET(request: Request) {
  try {
    const { userId } = await requireAuth();
    await connectToDatabase();
    const query = new URL(request.url).searchParams;
    const type = query.get("type");
    let slug = query.get("slug") ?? "";
    // Mission workspace has a persistent id, resolve its real slug server-side.
    if (type === "mission" && query.get("missionId")) {
      const mission = await MissionModel.findById(query.get("missionId")).select("slug").lean();
      slug = mission?.slug ?? "";
    }
    const context = associationSchema.parse({ type, slug, stageKey: query.get("stageKey") || undefined });
    return NextResponse.json({ notebooks: (await publishedNotebooks(userId, context)).map(r => notebookSummary(r, context)) }, { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
