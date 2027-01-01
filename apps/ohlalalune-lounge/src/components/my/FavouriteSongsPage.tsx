"use client";

import Link from "next/link";
import { useState } from "react";

import { director } from "@/api/director";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { NextHearing } from "./NextHearing";
import { SongTabs } from "./SongTabs";
import { useAnswer } from "./useAnswer";

const words = text.favourites;

export function FavouriteSongsPage() {
  const { answer, isUnavailable, setAnswer } = useAnswer(director.listFavouriteSongs);
  const [problem, setProblem] = useState<string | null>(null);
  const songs = answer?.songs;

  const drop = async (favouriteSongId: string) => {
    setProblem(null);
    try {
      await director.dropFavouriteSong(favouriteSongId);
      setAnswer((kept) => kept && { songs: kept.songs.filter((song) => song.favouriteSongId !== favouriteSongId) });
    } catch (error) {
      setProblem(explain(error));
    }
  };

  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
      </header>
      <SongTabs />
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
                    <NextHearing hearing={song.hearing} />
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
