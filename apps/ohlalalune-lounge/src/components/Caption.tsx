"use client";

import { useEffect, useState } from "react";

import type { RoomView } from "@/room/room";
import { formatTime } from "@/text/format";
import { text } from "@/text/vi";

const SHOWN_FOR = 7_000;
/** These stay: they answer "what am I waiting for?". */
const LASTING = new Set(["closed", "waiting", "finished", "cancelled"]);

interface Words {
  title: string;
  line: string;
}

function wordsFor({ performance, segment, stagingMode }: RoomView, { isEvening = true, startsAt }: CaptionProps): Words {
  const title = performance?.title ?? "";
  if (!segment) return { title, line: "" };
  if (stagingMode === "band_interlude" && segment.stagingMode !== "band_interlude") return { title, line: text.room.bandFills };
  if (segment.caption) return { title, line: segment.caption };
  if (performance) return { title, line: performance.artist };
  if (segment.kind === "waiting")
    return { title, line: startsAt ? text.room.waitingUntil(formatTime(startsAt)) : text.room.waiting };
  if (segment.kind === "cancelled" && !isEvening) return { title, line: text.room.roomClosed };
  if (segment.kind === "closed" || segment.kind === "finished" || segment.kind === "cancelled")
    return { title, line: text.room[segment.kind] };
  return { title, line: "" };
}

interface CaptionProps {
  view: RoomView;
  startsAt: number | null;
  /** False in a room that is open around the clock. */
  isEvening?: boolean;
}

/** Beside a player the words move up to the header: nothing may cover it. */
export function Caption(props: CaptionProps) {
  const { view } = props;
  const key = `${view.segment?.segmentId}/${view.stagingMode}`;
  const [hiddenKey, setHiddenKey] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setHiddenKey(key), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [key]);

  const { line, title } = wordsFor(view, props);
  const isLasting = LASTING.has(view.segment?.kind ?? "") || view.screen !== null;
  const isHidden = (!title && !line) || (!isLasting && hiddenKey === key);
  return (
    <div className={view.screen ? "caption inHeader" : "caption"} aria-live="polite" data-hidden={isHidden}>
      {title && <h2>{title}</h2>}
      {line && <p>{line}</p>}
    </div>
  );
}
