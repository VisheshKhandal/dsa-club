import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/auth-guard";
import { startReviewSession } from "@/features/revision/services/review-session.service";

export default async function RevisionSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const userId = await requireUserId();
  const { id } = await params;
  let sessionId: string | null = null;
  try {
    sessionId = await startReviewSession(userId, undefined, id);
  } catch (error) {
    console.error("Failed to start review session for queue item:", id, error);
    redirect("/revision");
  }
  if (sessionId) {
    redirect(`/revision/run/${sessionId}`);
  }
  redirect("/revision");
}
