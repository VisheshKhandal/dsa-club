import { requireUserId } from "@/lib/auth-guard";
import { ReviewPlayer } from "@/components/product/review-player";
export default async function ReviewRunPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUserId();
  return <ReviewPlayer sessionId={(await params).id} />;
}
