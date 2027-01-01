"use client";

import Link from "next/link";
import { useState } from "react";

import { director, type HeardSong, type ListeningDiary } from "@/api/director";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { recallName } from "@/components/common/guestName";
import { Icon } from "@/components/common/Icon";
import { explain, formatTime, nameOfDay } from "@/text/format";
import { text } from "@/text/vi";

import { NextHearing } from "./NextHearing";
import { SongTabs } from "./SongTabs";
import { useAnswer } from "./useAnswer";

const words = text.diary;

export function ListeningDiaryPage() {
  const { answer: diary, isUnavailable, setAnswer } = useAnswer(director.readListeningDiary);
  const [problem, setProblem] = useState<string | null>(null);

  /** Shows a change as soon as the Director has made it. */
  const attempt = async (work: () => Promise<(known: ListeningDiary) => ListeningDiary>) => {
    setProblem(null);
    try {
      const change = await work();
      setAnswer((known) => known && change(known));
    } catch (error) {
      setProblem(explain(error));
    }
  };
  const toggleHeart = (song: HeardSong) =>
    attempt(async () => {
      if (song.favouriteSongId) {
        await director.dropFavouriteSong(song.favouriteSongId);
        return withSong({ ...song, favouriteSongId: undefined });
      }
      return withSong({ ...song, ...(await director.likeHeardSong(song.heardSongId)) });
    });
  const remove = ({ heardSongId }: HeardSong) =>
    attempt(async () => {
      await director.removeHeardSong(heardSongId);
      return (known) => ({ ...known, songs: known.songs.filter((song) => song.heardSongId !== heardSongId) });
    });
  const clear = () =>
    attempt(async () => {
      await director.clearListeningDiary();
      return (known) => ({ ...known, songs: [] });
    });
  const keep = (isKept: boolean) =>
    attempt(async () => {
      // Also for somebody who was never here: there has to be someone who said no.
      await director.openGuestSession(recallName() || text.ticket.defaultName);
      await director.switchListeningDiary(isKept);
      return (known) => ({ ...known, isKept });
    });

  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
      </header>
      <SongTabs />
      <section>
        {!diary && <p role="status">{isUnavailable ? words.unavailable : words.loading}</p>}
        {problem && <p role="alert">{problem}</p>}
        {diary?.songs.length === 0 && (
          <>
            <p>{diary.isOffered && diary.isKept ? words.none : words.empty}</p>
            <div className="choices">
              <Link className="button primary" href="/">
                {text.stub.goListen}
              </Link>
            </div>
          </>
        )}
        {daysOf(diary?.songs ?? []).map(({ day, songs }) => (
          <section key={day} className="diaryDay" aria-label={day}>
            <h2>{day}</h2>
            <ul className="notices">
              {songs.map((song) => (
                <HeardSongLine
                  key={song.heardSongId}
                  song={song}
                  onToggleHeart={() => void toggleHeart(song)}
                  onRemove={() => void remove(song)}
                />
              ))}
            </ul>
          </section>
        ))}
      </section>
      {diary && <DiaryChoice diary={diary} onKeep={(isKept) => void keep(isKept)} onClear={() => void clear()} />}
    </main>
  );
}

function HeardSongLine({ song, onRemove, onToggleHeart }: { song: HeardSong; onRemove(): void; onToggleHeart(): void }) {
  return (
    <li className="heardSong" aria-label={song.title}>
      <div>
        <h3>{song.title}</h3>
        <p>{song.artist}</p>
        <p className="heardWhen">{words.heard(formatTime(song.heardAtMilliseconds), song.showTitle, song.times)}</p>
        {song.hearing && <NextHearing hearing={song.hearing} />}
      </div>
      <div>
        <button
          type="button"
          className="heart"
          aria-pressed={song.favouriteSongId !== undefined}
          aria-label={text.setList.like(song.title)}
          onClick={onToggleHeart}
        >
          <Icon name="favourite" />
        </button>
        <ConfirmButton question={words.confirmRemove} onConfirm={onRemove}>
          {words.remove}
        </ConfirmButton>
      </div>
    </li>
  );
}

/** Whether anything is written down at all, and the way to get rid of it. */
function DiaryChoice(props: { diary: ListeningDiary; onKeep(isKept: boolean): void; onClear(): void }) {
  const { isKept, isOffered, songs } = props.diary;
  return (
    <section>
      <h2>{words.choice}</h2>
      <p role="status">{isOffered ? words.states[isKept ? "on" : "off"] : words.notOffered}</p>
      <div className="choices">
        {isOffered && (
          <button type="button" onClick={() => props.onKeep(!isKept)}>
            {isKept ? words.turnOff : words.turnOn}
          </button>
        )}
        {songs.length > 0 && (
          <ConfirmButton question={words.confirmClear} onConfirm={props.onClear}>
            {words.clear}
          </ConfirmButton>
        )}
      </div>
    </section>
  );
}

const withSong = (changed: HeardSong) => (known: ListeningDiary) => ({
  ...known,
  songs: known.songs.map((song) => (song.heardSongId === changed.heardSongId ? changed : song)),
});

/** The songs come with the last one first, so a day is a stretch of them. */
function daysOf(songs: HeardSong[]): { day: string; songs: HeardSong[] }[] {
  const days: { day: string; songs: HeardSong[] }[] = [];
  const now = Date.now();
  for (const song of songs) {
    const day = nameOfDay(song.heardAtMilliseconds, now);
    const last = days.at(-1);
    if (last?.day === day) last.songs.push(song);
    else days.push({ day, songs: [song] });
  }
  return days;
}
