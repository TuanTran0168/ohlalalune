"use client";

import Link from "next/link";
import { type Ref, useEffect, useState } from "react";

import { director, type FoundSong } from "@/api/director";
import { describeHearing } from "@/text/format";
import { text } from "@/text/vi";

const words = text.songSearch;
/** What the Director accepts. */
const SHORTEST = 2;
const LONGEST = 80;
/** Somebody who types keeps a faster pace than this. */
const PAUSE = 250;
/** A music room goes on to the next song every few minutes. */
const REFRESH_EVERY = 60_000;

/** One letter is the beginning of nearly every song. */
export const isSearching = (typed: string): boolean => typed.trim().length >= SHORTEST;

interface SearchBoxProps {
  ref: Ref<HTMLInputElement>;
  typed: string;
  onType(typed: string): void;
}

export function SearchBox({ onType, ref, typed }: SearchBoxProps) {
  return (
    <search className="songSearch">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m15.5 15.5 5 5" />
      </svg>
      <input
        ref={ref}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={LONGEST}
        aria-label={words.label}
        placeholder={words.placeholder}
        value={typed}
        onChange={(event) => onType(event.target.value)}
        // The answer is there already; what is left to do is to put the keyboard away.
        onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()}
      />
    </search>
  );
}

/** The songs found last stay until there is a new answer, so that nothing flickers while somebody types. */
export function FoundSongs({ typed }: { typed: string }) {
  const asked = typed.trim();
  const [songs, setSongs] = useState<FoundSong[] | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);

  useEffect(() => {
    let isGone = false;
    const ask = () =>
      director.searchSongs(asked).then(
        (answer) => {
          // An answer to what was typed before may come after the next one.
          if (isGone) return;
          setSongs(answer.songs);
          setIsUnavailable(false);
        },
        () => !isGone && setIsUnavailable(true),
      );
    const pause = setTimeout(() => void ask(), PAUSE);
    const timer = setInterval(() => void ask(), REFRESH_EVERY);
    return () => {
      isGone = true;
      clearTimeout(pause);
      clearInterval(timer);
    };
  }, [asked]);

  return (
    <section className="foundSongs" aria-label={words.results}>
      <p role="status">{isUnavailable ? words.unavailable : statusOf(songs)}</p>
      {songs && songs.length > 0 && (
        <ul>
          {songs.map((song) => (
            <li key={`${song.title}\n${song.artist}`}>
              <h3>{song.title}</h3>
              <p>{song.artist}</p>
              <div className="heardAt">
                {song.hearings.map((hearing) => (
                  <Link
                    key={hearing.showId}
                    href={`/shows/${hearing.showId}`}
                    data-is-on-stage={hearing.atMilliseconds <= Date.now()}
                  >
                    {describeHearing(hearing)}
                  </Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function statusOf(songs: FoundSong[] | null): string {
  if (!songs) return words.looking;
  return songs.length === 0 ? words.none : words.found(songs.length);
}
