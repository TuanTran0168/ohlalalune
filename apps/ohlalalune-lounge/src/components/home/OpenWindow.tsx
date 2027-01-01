"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { director, type ShowSummary } from "@/api/director";
import { SongProgress } from "@/components/common/SongProgress";
import { useStore } from "@/components/common/useStore";
import { lookOf } from "@/components/common/useTheme";
import { withPictures } from "@/components/common/withPictures";
import { OpenStage } from "@/live/openStage";
import type { RoomWindow } from "@/stage/room/roomWindow";
import { nameOfScenery } from "@/stage/sceneries/names";
import { text } from "@/text/vi";

import { ThemesToday } from "./ThemesToday";

/** Seen from the street, every room looks like the house. */
const HOUSE_LOOK = lookOf(null);

interface Seen {
  stage: OpenStage;
  room: RoomWindow;
}

/** The first thing a visitor sees is the show itself, as it is at this moment. */
export function OpenWindow({ show }: { show: ShowSummary }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState<Seen | null>(null);
  const { showId } = show;
  useEffect(
    () =>
      withPictures(({ RoomWindow }) => {
        if (!canvas.current) return null;
        const stage = new OpenStage(() => director.readStage(showId));
        const room = new RoomWindow(canvas.current, stage, HOUSE_LOOK);
        setSeen({ stage, room });
        return () => {
          room.dispose();
          stage.close();
        };
      }),
    [showId],
  );
  return (
    <>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="windowFoot">
        {seen ? <OnStage seen={seen} show={show} /> : <h2>{show.title}</h2>}
        <Link className="button primary" href={`/shows/${showId}`} aria-label={text.home.listenTo(show.title)}>
          {text.home.listen}
        </Link>
      </div>
    </>
  );
}

function OnStage({ seen: { room, stage }, show }: { seen: Seen; show: ShowSummary }) {
  const { performance, segment } = useStore(room.view);
  const place = `${show.title} · ${nameOfScenery(show.sceneryKey)}`;
  if (!performance || !segment) {
    return (
      <div>
        <h2>{show.title}</h2>
        <p>{show.currentSongTitle ? text.home.soon(show.currentSongTitle) : nameOfScenery(show.sceneryKey)}</p>
        <ThemesToday parts={show.dayParts} />
      </div>
    );
  }
  return (
    <div>
      <p className="tag">{text.home.onStage}</p>
      <h2>{performance.title}</h2>
      <p>{performance.artist}</p>
      <SongProgress key={segment.startsAtMilliseconds} segment={segment} serverNow={stage.serverNow} />
      <p className="windowPlace">{place}</p>
      <ThemesToday parts={show.dayParts} />
    </div>
  );
}
