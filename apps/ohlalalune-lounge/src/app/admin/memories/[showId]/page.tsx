import type { Metadata } from "next";

import { MemoryReview } from "@/components/admin/MemoryReview";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.memory.title };

export default async function Page({ params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;
  return <MemoryReview key={showId} showId={showId} />;
}
