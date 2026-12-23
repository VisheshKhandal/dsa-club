import { NextResponse } from "next/server";
import { requireUserId } from "@/lib/auth-guard";
import { getReviewOverview } from "@/features/revision/services/review-selection.service";
import { reviewError, reviewHeaders } from "@/features/revision/services/review-http";
export async function GET(request: Request) {
  try {
    const overview = await getReviewOverview(await requireUserId(), undefined, new Date(), true);
    const cursor = new URL(request.url).searchParams.get("after");
    const index = cursor ? overview.backlog.findIndex(c => c.id === cursor) : -1;
    if (cursor && index < 0) throw new Error("The backlog changed. Refresh the review overview.");
    const items = overview.backlog.slice(index + 1, index + 41);
    return NextResponse.json({ items, nextCursor: index + 41 < overview.backlog.length ? items.at(-1)?.id : null }, { headers: reviewHeaders });
  } catch (error) { return reviewError(error); }
}
