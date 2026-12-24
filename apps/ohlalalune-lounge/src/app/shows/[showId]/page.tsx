import { ShowVisit } from "@/components/ShowVisit";

export default async function Page({ params }: { params: Promise<{ showId: string }> }) {
  const { showId } = await params;
  return <ShowVisit key={showId} showId={showId} />;
}
