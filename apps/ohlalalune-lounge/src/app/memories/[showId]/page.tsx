import type { Metadata } from "next";

import { MemoryVisit } from "@/components/room/MemoryVisit";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.memory.title };

export default async function Page({ params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;
  return <MemoryVisit key={showId} showId={showId} />;
}
