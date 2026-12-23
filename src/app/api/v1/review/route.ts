import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth-guard";
import { getReviewOverview } from "@/features/revision/services/review-selection.service";
import { reviewError, reviewHeaders } from "@/features/revision/services/review-http";
export async function GET() {
  try { return NextResponse.json(await getReviewOverview(await requireUserId()), { headers: reviewHeaders }); }
  catch (error) { return reviewError(error); }
}
