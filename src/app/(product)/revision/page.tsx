import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ReviewDashboard } from "@/components/product/review-dashboard";
import { getReviewOverview } from "@/features/revision/services/review-selection.service";
import { requireUserId } from "@/lib/auth-guard";
import { SkeletonRevision } from "@/components/product/ui";

async function RevisionDataLoader({ userId }: { userId: string }) {
  const data = await getReviewOverview(userId);
  return <ReviewDashboard data={data} />;
}

export default async function RevisionPage({
  searchParams,
}: {
  searchParams?: Promise<{ id?: string }>;
}) {
  const userId = await requireUserId();
  const sp = searchParams ? await searchParams : {};
  if (sp?.id) {
    redirect(`/revision/session/${sp.id}`);
  }

  return (
    <Suspense fallback={<SkeletonRevision />}>
      <RevisionDataLoader userId={userId} />
    </Suspense>
  );
}
