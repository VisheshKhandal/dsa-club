import { requireAdmin } from "@/lib/rbac";
import { NotebookPublishing } from "@/components/studio/notebook-publishing";
export default async function NotebookPublishingPage() {
  await requireAdmin();
  return <NotebookPublishing />;
}
