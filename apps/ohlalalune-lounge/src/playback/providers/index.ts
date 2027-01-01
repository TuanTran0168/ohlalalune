import type { Performance } from "@ohlalalune/contracts";

import { openSoundCloud } from "./soundcloud";
import type { OpenTrackPlayer, TrackPlayer, TrackRequest } from "./trackPlayer";
import { openVimeo } from "./vimeo";
import { openYouTube } from "./youtube";

type EmbeddedProvider = Extract<Performance["source"], { kind: "embedded" }>["provider"];

/** The keys are those of contracts/music-providers.json that can be played. */
const PLAYERS: Record<"youtube" | EmbeddedProvider, OpenTrackPlayer> = {
  youtube: openYouTube,
  soundcloud: openSoundCloud,
  vimeo: openVimeo,
};

export type PlayableProvider = keyof typeof PLAYERS;

export const isPlayableProvider = (key: string): key is PlayableProvider => Object.hasOwn(PLAYERS, key);

export async function openTrackPlayer(provider: string, request: TrackRequest): Promise<TrackPlayer> {
  // A page that has been open for a day may not know the newest place.
  if (!isPlayableProvider(provider)) throw new Error(`no player for ${provider}`);
  return PLAYERS[provider](request);
}
