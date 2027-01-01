import type { LinkedTrack } from "@/api/director";

import { type ChosenSong, chosenLink, sourceKeyOf, sourceOfLink } from "./chosenSong";

/** The Director refuses anything outside. */
const SHORTEST_MILLISECONDS = 10_000;
const LONGEST_MILLISECONDS = 20 * 60_000;

const ADDRESS = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/\S+$/i;
/** What people write around an address. */
const AROUND = /^[(<"'[]+|[)>"'\],;.]+$/g;

/** Lists are copied from messages, so there are names and numbers between the links. */
export function readLinks(pasted: string): string[] {
  const written = pasted.split(/\s+/).map((word) => word.replace(AROUND, ""));
  const links = written.filter((word) => ADDRESS.test(word));
  const whole = pasted.trim();
  // The Director knows best how to say that this is no link.
  if (links.length === 0) return whole ? [whole] : [];
  return [...new Set(links)];
}

/** One pasted link, and what is known about it so far. */
export interface PastedLink {
  link: string;
  track?: LinkedTrack;
  /** Why it cannot be used, in words for the staff. */
  problem?: string;
  /** Only when asking once more may help. */
  canAskAgain?: boolean;
  title: string;
  artist: string;
  /** 0 until the player has told it. */
  durationMilliseconds: number;
  /** Its player says nothing by itself, so the others go first. */
  isSlow?: boolean;
}

export type LinkStatus = "asking" | "refused" | "elsewhere" | "taken" | "trying" | "badLength" | "unnamed" | "ready";

export const pastedLink = (link: string): PastedLink => ({ link, title: "", artist: "", durationMilliseconds: 0 });

export const sourceKeyOfLink = ({ track }: PastedLink): string | undefined =>
  track?.trackId && sourceKeyOf(sourceOfLink(track.provider, track.trackId));

export function statusOf(pasted: PastedLink, isTaken: (sourceKey: string) => boolean): LinkStatus {
  const { artist, durationMilliseconds, problem, title, track } = pasted;
  if (problem) return "refused";
  if (!track) return "asking";
  const sourceKey = sourceKeyOfLink(pasted);
  if (!track.isPlayable || !sourceKey) return "elsewhere";
  if (isTaken(sourceKey)) return "taken";
  if (durationMilliseconds === 0) return "trying";
  if (durationMilliseconds < SHORTEST_MILLISECONDS || durationMilliseconds > LONGEST_MILLISECONDS) return "badLength";
  return title.trim() && artist.trim() ? "ready" : "unnamed";
}

/** Two links may lead to the same song. Only the first of them counts. */
export const statusesOf = (links: PastedLink[], isTaken: (sourceKey: string) => boolean): LinkStatus[] => {
  const seen = new Set<string>();
  return links.map((pasted) => {
    const sourceKey = sourceKeyOfLink(pasted);
    const status = statusOf(pasted, (key) => seen.has(key) || isTaken(key));
    if (sourceKey) seen.add(sourceKey);
    return status;
  });
};

export function songOf({ artist, durationMilliseconds, title, track }: PastedLink): ChosenSong | null {
  if (!track?.trackId) return null;
  return chosenLink(sourceOfLink(track.provider, track.trackId), { title, artist, durationMilliseconds });
}
