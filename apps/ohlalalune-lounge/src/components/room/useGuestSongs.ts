import { useEffect, useState } from "react";

import { type AskedSong, director, type GuestSongBook } from "@/api/director";
import { useAttempt } from "@/components/common/useAttempt";

/**
 * What guests asked for in this room. Every change of the queue is a revision of
 * the show, so nobody has to ask again and again.
 */
export function useGuestSongs(showId: string, revision: number | undefined) {
  const [book, setBook] = useState<GuestSongBook | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const { attempt, isBusy, problem } = useAttempt();

  useEffect(() => {
    if (revision === undefined) return;
    let isGone = false;
    director.readGuestSongs(showId, revision).then(
      (found) => {
        if (isGone) return;
        setBook(found);
        setIsUnavailable(false);
      },
      () => !isGone && setIsUnavailable(true),
    );
    return () => {
      isGone = true;
    };
  }, [showId, revision]);

  const change = (work: () => Promise<{ revision: number } | undefined>) =>
    attempt(async () => {
      const changed = await work();
      setBook(await director.readGuestSongs(showId, changed?.revision ?? 0));
    });
  const ask = (song: AskedSong) => change(() => director.askForSong(showId, song));
  const takeBack = (requestId: string) => change(() => director.takeBackSong(showId, requestId));
  return { ask, book, isBusy, isUnavailable, problem, takeBack };
}
