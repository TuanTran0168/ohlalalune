"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, type FavouriteSong } from "@/api/director";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { describeHearing, explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.favourites;
/** A music room goes on to the next song every few minutes. */
const REFRESH_EVERY = 60_000;

export function FavouriteSongsPage() {
  const [songs, setSongs] = useState<FavouriteSong[] | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let isGone = false;
    const read = async () => {
      try {
        const answer = await director.listFavouriteSongs();
        if (isGone) return;
        setSongs(answer.songs);
        setIsUnavailable(false);
      } catch {
        if (!isGone) setIsUnavailable(true);
      }
    };
    void read();
    const timer = setInterval(() => void read(), REFRESH_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, []);

  const drop = async (favouriteSongId: string) => {
    setProblem(null);
    try {
      await director.dropFavouriteSong(favouriteSongId);
      setSongs((kept) => kept?.filter((song) => song.favouriteSongId !== favouriteSongId) ?? null);
    } catch (error) {
      setProblem(explain(error));
    }
  };

  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
      </header>
      <section>
        {!songs && <p role="status">{isUnavailable ? words.unavailable : words.loading}</p>}
        {problem && <p role="alert">{problem}</p>}
        {songs?.length === 0 && (
          <>
            <p>{words.none}</p>
            <div className="choices">
              <Link className="button primary" href="/">
                {text.stub.goListen}
              </Link>
            </div>
          </>
        )}
        {songs && songs.length > 0 && (
          <>
            <p>
              {words.intro} <Link href="/notices">{text.wishes.how}</Link>
            </p>
            <ul className="notices">
              {songs.map((song) => (
                <li key={song.favouriteSongId} aria-label={song.title}>
                  <h3>{song.title}</h3>
                  <p>{song.artist}</p>
                  <div className="noticeFoot">
                    {song.hearing ? (
                      <Link href={`/shows/${song.hearing.showId}`}>{describeHearing(song.hearing)}</Link>
                    ) : (
                      <span>{words.nowhere}</span>
                    )}
                    <ConfirmButton
                      className="button"
                      question={words.confirmDrop}
                      onConfirm={() => void drop(song.favouriteSongId)}
                    >
                      {words.drop}
                    </ConfirmButton>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
