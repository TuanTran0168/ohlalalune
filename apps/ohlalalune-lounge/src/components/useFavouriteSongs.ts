import { useEffect, useState } from "react";

import { director } from "@/api/director";

/**
 * Which songs of this show the guest likes. The Director knows when two
 * performances are the same song, so it is asked again with every revision of the show.
 */
export function useFavouriteSongs(showId: string, revision: number | undefined) {
  const [liked, setLiked] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (revision === undefined) return;
    let isGone = false;
    // Without an answer the hearts stay empty, and pressing one twice does no harm.
    director.listFavouriteSongsOfShow(showId, revision).then(
      ({ songs }) => !isGone && setLiked(new Map(songs.map((song) => [song.performanceId, song.favouriteSongId]))),
      () => {},
    );
    return () => {
      isGone = true;
    };
  }, [showId, revision]);

  /** Returns whether the song is liked now. */
  const toggle = async (performanceId: string): Promise<boolean> => {
    const favouriteSongId = liked.get(performanceId);
    if (favouriteSongId === undefined) {
      const kept = await director.likeSong(showId, performanceId);
      setLiked((before) => new Map(before).set(performanceId, kept.favouriteSongId));
      return true;
    }
    await director.dropFavouriteSong(favouriteSongId);
    // The evening may play the same song twice.
    setLiked((before) => new Map([...before].filter(([, kept]) => kept !== favouriteSongId)));
    return false;
  };
  return { liked, toggle };
}
