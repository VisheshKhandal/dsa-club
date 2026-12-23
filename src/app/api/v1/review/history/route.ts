import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth-guard";
import { getReviewHistory } from "@/features/revision/services/review-history.service";
import { reviewError, reviewHeaders } from "@/features/revision/services/review-http";
export async function GET(request: Request) {
  try { return NextResponse.json(await getReviewHistory(await requireUserId(), new URL(request.url).searchParams.get("cursor") || undefined), { headers: reviewHeaders }); }
  catch (error) { return reviewError(error); }
}
