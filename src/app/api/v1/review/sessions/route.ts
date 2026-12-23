import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/auth-guard";
import { startReviewSession } from "@/features/revision/services/review-session.service";
import { reviewError, reviewHeaders } from "@/features/revision/services/review-http";
export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const input = z.object({ budget: z.number().int().min(1).max(60).optional(), queueId: z.string().regex(/^[a-f\d]{24}$/i).optional() }).parse(await request.json());
    return NextResponse.json({ id: await startReviewSession(userId, input.budget, input.queueId) }, { headers: reviewHeaders });
  } catch (error) { return reviewError(error); }
}
