import Link from "next/link";

import type { SongHearing } from "@/api/director";
import { describeHearing } from "@/text/format";
import { text } from "@/text/vi";

/** The way to where a song is heard first. */
export function NextHearing({ hearing }: { hearing?: SongHearing }) {
  if (!hearing) return <span>{text.hearings.nowhere}</span>;
  return <Link href={`/shows/${hearing.showId}`}>{describeHearing(hearing)}</Link>;
}
