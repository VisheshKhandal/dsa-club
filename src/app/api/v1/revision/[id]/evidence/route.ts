import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/rbac";
import { getReviewEvidence, commitReviewEvidence, recordReviewHelp } from "@/features/learning/services/review-evidence.service";
import { PRIVATE_HEADERS } from "@/features/notebooks/services/notebook.service";
import { notebookError, requireSameOrigin } from "@/features/notebooks/services/http";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  try {
    const { userId } = await requireAuth();
    const { id } = await params;
    return NextResponse.json(await getReviewEvidence(userId, id), { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    requireSameOrigin(request);
    const { userId } = await requireAuth();
    const { id } = await params;
    const input = z.discriminatedUnion("action", [
      z.object({ action: z.literal("commit"), recallText: z.string().max(10000), answer: z.enum(["yes", "partial", "no"]) }),
      z.object({ action: z.literal("help"), hint: z.number().int().min(1).max(10).optional() }),
    ]).parse(await request.json());
    const evidence = input.action === "commit" ? await commitReviewEvidence(userId, id, input.recallText, input.answer) : await recordReviewHelp(userId, id, input.hint);
    return NextResponse.json(evidence, { headers: PRIVATE_HEADERS });
  } catch (error) { return notebookError(error); }
}
