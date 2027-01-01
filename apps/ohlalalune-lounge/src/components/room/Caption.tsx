"use client";

import { useEffect, useState } from "react";

import { SongProgress } from "@/components/common/SongProgress";
import type { RoomView } from "@/stage/room/room";
import { formatTime, nameOfGenre } from "@/text/format";
import { text } from "@/text/vi";

const SHOWN_FOR = 7_000;
/** These stay: they answer "what am I waiting for?". */
const LASTING = new Set(["closed", "waiting", "finished", "cancelled"]);

interface Words {
  title: string;
  line: string;
}

function wordsFor(
  { comingUp, performance, segment, stagingMode, theme }: RoomView,
  { isEvening = true, startsAt }: CaptionProps,
): Words {
  // Between two songs the room says what this part of the day is called.
  const title = performance?.title ?? (segment?.kind === "interlude" ? theme : undefined) ?? "";
  if (!segment) return { title, line: "" };
  if (stagingMode === "band_interlude" && segment.stagingMode !== "band_interlude") return { title, line: text.room.bandFills };
  if (segment.caption) return { title, line: segment.caption };
  if (performance) return { title, line: [performance.artist, nameOfGenre(performance.genreKey)].filter(Boolean).join(" · ") };
  if (segment.kind === "waiting")
    return { title, line: startsAt ? text.room.waitingUntil(formatTime(startsAt)) : text.room.waiting };
  if (segment.kind === "cancelled" && !isEvening) return { title, line: text.room.roomClosed };
  if (segment.kind === "closed" || segment.kind === "finished" || segment.kind === "cancelled")
    return { title, line: text.room[segment.kind] };
  return { title, line: comingUp ? text.room.comingUp(comingUp.title) : "" };
}

interface CaptionProps {
  view: RoomView;
  startsAt: number | null;
  /** False in a room that is open around the clock. */
  isEvening?: boolean;
  /** Missing where something else tells how far the song is. */
  serverNow?(): number;
}

/**
 * A new song is announced in large letters. After that its name stays in the
 * header, for everybody who comes in late or looks up in the middle of it.
 * Beside a player there is only the header: nothing may cover it.
 */
export function Caption(props: CaptionProps) {
  const { serverNow, view } = props;
  const key = `${view.segment?.segmentId}/${view.stagingMode}`;
  const [hiddenKey, setHiddenKey] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setHiddenKey(key), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [key]);

  const { line, title } = wordsFor(view, props);
  const isLasting = LASTING.has(view.segment?.kind ?? "");
  const isHidden = (!title && !line) || (!isLasting && hiddenKey === key);
  const { screen, segment } = view;
  const staysInHeader = screen !== null || (isHidden && title !== "");
  const progress = segment?.kind === "song" && serverNow && (
    <SongProgress key={segment.startsAtMilliseconds} segment={segment} serverNow={serverNow} />
  );
  return (
    <>
      {!screen && (
        <div className="caption" aria-live="polite" data-hidden={isHidden}>
          {title && <h2>{title}</h2>}
          {line && <p>{line}</p>}
          {progress}
        </div>
      )}
      {staysInHeader && (
        <div className="caption inHeader" aria-live={screen ? "polite" : undefined} aria-hidden={!screen}>
          {title && <h2>{title}</h2>}
          {line && <p>{line}</p>}
          {/* A player has a line of its own, and this header ends where the player begins. */}
          {!screen && progress}
        </div>
      )}
    </>
  );
}
