import { FieldNotesEntry } from "@/components/learning/field-notes";
import Link from "next/link";

export default async function NotebookSectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <div className="space-y-4 p-5"><h1 className="text-2xl font-semibold">Field Notes</h1><p>Close the reader to return to your previous task.</p><Link href="/learn" className="underline">Return to Learn</Link><FieldNotesEntry initialId={id} /></div>;
}
