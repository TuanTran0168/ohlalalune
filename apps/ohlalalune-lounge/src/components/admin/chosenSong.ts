import { GENRES_OF_HOUSE_TUNES } from "@ohlalalune/contracts";

import type { ArrangementKey, DraftSong, GenreKey, Recording, StagingMode } from "@/api/staff";
import type { TrackFacts } from "@/playback/trackPreview";
import { houseText } from "@/text/house";

const words = houseText.composer;
const HOUSE_SONG_MILLISECONDS = 90_000;
/** The band repeats a tune until its time is over. */
export const HOUSE_SONG_LENGTHS = [HOUSE_SONG_MILLISECONDS, 180_000, 270_000, 360_000];
export const ARRANGEMENT_KEYS = Object.keys(words.arrangements) as ArrangementKey[];

/** Nothing may be drawn into the player of somebody else, so its picture cannot melt into the room. */
const STAGINGS_OF_LINKS: StagingMode[] = ["big_screen", "singer_beside_screen"];
const STAGINGS_OF_OWN_VIDEO: StagingMode[] = [...STAGINGS_OF_LINKS, "blended_video"];

export interface ChosenSong extends DraftSong {
  /** The same recording may be performed twice. */
  key: string;
  shownTitle: string;
  durationMilliseconds: number;
  /** The ways to show it. Empty for a song without a picture. */
  stagings: StagingMode[];
}

/** What makes two songs the same one. */
export const sourceKeyOf = ({ arrangementKey, provider, recordingId, trackId, videoId }: Omit<DraftSong, "mood">) =>
  recordingId ?? videoId ?? (trackId && `${provider}:${trackId}`) ?? arrangementKey;

/** Where a song plays that somebody else put on the internet. */
type LinkSource = Pick<DraftSong, "provider" | "trackId" | "videoId">;

/** YouTube has rules of its own, and so a field of its own. */
export const sourceOfLink = (provider: string, trackId: string): LinkSource =>
  provider === "youtube" ? { videoId: trackId } : { provider, trackId };

function namedSource(song: ChosenSong): Partial<DraftSong> {
  const { arrangementKey, artist, durationMilliseconds, provider, recordingId, tempo, title, trackId, videoId } = song;
  if (recordingId) return { recordingId };
  if (videoId) return { videoId, durationMilliseconds, title, artist };
  if (trackId) return { provider, trackId, durationMilliseconds, title, artist };
  return {
    arrangementKey,
    title,
    artist,
    ...(tempo && { tempo }),
    ...(durationMilliseconds !== HOUSE_SONG_MILLISECONDS && { durationMilliseconds }),
  };
}

export const toDraftSong = (song: ChosenSong): DraftSong => ({
  mood: song.mood,
  ...namedSource(song),
  ...(song.singer && { singer: song.singer }),
  ...(song.genreKey && { genreKey: song.genreKey }),
  ...(song.stagingMode && { stagingMode: song.stagingMode }),
  ...(song.captionAfter && { captionAfter: song.captionAfter }),
});

/** Fills in what the Director does not repeat, or null when the recording is gone. */
export function recallSong(song: DraftSong, recordings: Recording[]): ChosenSong | null {
  const { artist = "", durationMilliseconds = 0, provider, title = "", trackId, videoId } = song;
  const isLink = videoId !== undefined || trackId !== undefined;
  const chosen = isLink
    ? chosenLink({ provider, trackId, videoId }, { title, artist, durationMilliseconds })
    : chosenSong(sourceKeyOf(song) ?? "", recordings);
  return chosen && { ...chosen, ...song, durationMilliseconds: durationMilliseconds || chosen.durationMilliseconds };
}

export const chosenLink = (source: LinkSource, { artist, durationMilliseconds, title }: TrackFacts): ChosenSong => ({
  key: crypto.randomUUID(),
  ...source,
  title,
  artist,
  shownTitle: title,
  durationMilliseconds,
  stagings: STAGINGS_OF_LINKS,
  stagingMode: "big_screen",
  mood: "warm",
});

export function chosenSong(choice: string, recordings: Recording[]): ChosenSong | null {
  const key = crypto.randomUUID();
  const recording = recordings.find(({ recordingId }) => recordingId === choice);
  if (recording) {
    const isVideo = recording.kind === "video";
    return {
      key,
      recordingId: recording.recordingId,
      shownTitle: recording.title,
      durationMilliseconds: recording.durationMilliseconds ?? 0,
      stagings: isVideo ? STAGINGS_OF_OWN_VIDEO : [],
      mood: "warm",
      ...(isVideo && { stagingMode: "big_screen" }),
    };
  }
  const arrangementKey = ARRANGEMENT_KEYS.find((candidate) => candidate === choice);
  if (!arrangementKey) return null;
  const title = words.arrangements[arrangementKey];
  return {
    key,
    arrangementKey,
    title,
    artist: words.houseBand,
    genreKey: GENRES_OF_HOUSE_TUNES[arrangementKey] as GenreKey,
    shownTitle: title,
    durationMilliseconds: HOUSE_SONG_MILLISECONDS,
    stagings: [],
    mood: "warm",
  };
}
