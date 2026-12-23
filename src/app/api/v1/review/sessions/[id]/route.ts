import { NextResponse } from "next/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireUserId } from "@/lib/auth-guard";
import { actOnReviewSession, readReviewSession } from "@/features/revision/services/review-session.service";
import { reviewError, reviewHeaders } from "@/features/revision/services/review-http";
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  try { return NextResponse.json(await readReviewSession(await requireUserId(), (await params).id), { headers: reviewHeaders }); }
  catch (error) { return reviewError(error); }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const userId = await requireUserId();
    const input = z.object({ action: z.enum(["draft", "commit", "hint", "retry", "finalize", "skip", "pause", "resume", "end", "heartbeat"]),
      attemptId: z.string().regex(/^[a-f\d]{24}$/i).optional(), response: z.string().max(10000).optional(), dontRemember: z.boolean().optional(),
      rating: z.number().int().min(0).max(5).optional(), version: z.number().int().min(0).optional() }).parse(await request.json());
    const result = await actOnReviewSession(userId, (await params).id, input);
    if (["finalize", "skip", "pause", "end"].includes(input.action)) {
      const { revalidateDashboardCache } = await import("@/features/product/services/product.service");
      revalidateDashboardCache(userId); revalidatePath("/revision"); revalidatePath("/dashboard"); revalidatePath("/intelligence"); revalidatePath("/progress");
    }
    return NextResponse.json(result, { headers: reviewHeaders });
  } catch (error) { return reviewError(error); }
}
