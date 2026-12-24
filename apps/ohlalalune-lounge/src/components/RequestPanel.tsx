"use client";

import { useCallback, useEffect, useState } from "react";

import { type DedicationKey, director, type RequestBook } from "@/api/director";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const REFRESH_EVERY = 15_000;

export function RequestPanel({ serverNow, showId }: { showId: string; serverNow(): number }) {
  const [book, setBook] = useState<RequestBook | null>(null);
  const [isOpen, setIsOpen] = useState(true);
  const [dedicationKey, setDedicationKey] = useState<DedicationKey>("");
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const fresh = await director.readRequestBook(showId);
      setBook(fresh);
      setIsOpen(fresh.closesAtMilliseconds !== undefined && fresh.closesAtMilliseconds > serverNow());
    } catch (error) {
      setProblem(explain(error));
    }
  }, [serverNow, showId]);

  useEffect(() => {
    // Asked in a timer, so that the first answer arrives after this effect.
    const first = setTimeout(refresh);
    const timer = setInterval(refresh, REFRESH_EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);

  const ask = async (performanceId: string) => {
    setProblem(null);
    try {
      await director.requestSong(showId, performanceId, dedicationKey);
      await refresh();
    } catch (error) {
      setProblem(explain(error));
    }
  };

  if (book && book.songs.length === 0) return <p>{text.request.none}</p>;
  return (
    <>
      <p>{isOpen ? text.request.intro : text.request.closed}</p>
      {isOpen && (
        <label className="field">
          {text.request.dedication}
          <select value={dedicationKey} onChange={(event) => setDedicationKey(event.target.value as DedicationKey)}>
            {Object.entries(text.request.dedications).map(([key, words]) => (
              <option key={key} value={key}>
                {words}
              </option>
            ))}
          </select>
        </label>
      )}
      {problem && <p role="alert">{problem}</p>}
      <ul className="songs">
        {book?.songs.map((song) => {
          const isOwn = song.performanceId === book.ownPerformanceId;
          return (
            <li key={song.performanceId}>
              <div>
                <strong>{song.title}</strong>
                <small>
                  {song.artist}. {text.request.count(song.requestCount)}
                </small>
              </div>
              {isOwn ? (
                <span className="tag">{text.request.yours}</span>
              ) : (
                isOpen && (
                  <button type="button" onClick={() => void ask(song.performanceId)}>
                    {text.request.ask}
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
