"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { director, type ShowMemory } from "@/api/director";
import { useStore } from "@/components/common/useStore";
import { Memory, warmthOf } from "@/live/memory";
import type { Room } from "@/stage/room/room";
import { nameOfScenery } from "@/stage/sceneries/names";
import { explain, formatDate, formatLength, formatTime } from "@/text/format";
import { text } from "@/text/vi";

import { Caption } from "./Caption";
import { openRoom } from "./openRoom";
import { PlaybackHint } from "./PlaybackHint";
import { needsPlayer, SoundPanel } from "./SoundPanel";
import { useAwakeScreen } from "./useAwakeScreen";

const CURVE_COLUMNS = 160;
const CURVE_HEIGHT = 30;
/** Even a quiet stretch is a thin line, so that the evening is seen whole. */
const QUIET = 0.04;
const STEP_MILLISECONDS = 1_000;
const MINUTE_MILLISECONDS = 60_000;

/** Where the door leads. Staff come from another place than guests. */
interface WayBack {
  href: string;
  label: string;
}

const TO_THE_STUBS: WayBack = { href: "/ticket-stubs", label: text.stub.collection };

interface Stay {
  memory: Memory;
  room: Room;
}

/** An evening from the box of ticket stubs, with the applause of that night. */
export function MemoryVisit({
  read = director.readMemory,
  showId,
  wayBack = TO_THE_STUBS,
}: {
  showId: string;
  read?(showId: string): Promise<ShowMemory>;
  wayBack?: WayBack;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [evening, setEvening] = useState<ShowMemory | null>(null);
  const [stay, setStay] = useState<Stay | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    read(showId)
      .then(setEvening)
      .catch((error: unknown) => setProblem(explain(error)));
  }, [read, showId]);

  useEffect(() => {
    if (!evening || !canvas.current || !screen.current || !stage.current) return;
    const memory = new Memory(evening);
    const { close, room } = openRoom({ canvas: canvas.current, screen: screen.current, stage: stage.current }, memory, {
      showId,
    });
    setStay({ memory, room });
    return () => {
      close();
      memory.leave();
    };
  }, [evening, showId]);

  return (
    <main className="visit">
      <div className="stage" ref={stage}>
        <canvas ref={canvas} role="img" aria-label={text.room.canvas} />
        <div className="screen" ref={screen} hidden />
        {stay ? (
          <Doorway stay={stay} wayBack={wayBack} />
        ) : (
          <div className="ticket">
            <p className="ticketFoot">
              <span role={problem ? "alert" : undefined}>{problem ?? text.memory.loading}</span>
              {problem && <Link href={wayBack.href}>{wayBack.label}</Link>}
            </p>
          </div>
        )}
      </div>
      {stay && <Interior stay={stay} wayBack={wayBack} />}
    </main>
  );
}

function Doorway({ stay: { memory, room }, wayBack }: { stay: Stay; wayBack: WayBack }) {
  const { phase } = useStore(room.view);
  if (phase !== "outside") return null;
  const { content, cues } = memory.evening;
  const enter = () => {
    room.wakeSound();
    memory.enter();
    room.walkIn("street");
  };
  return (
    <div className="ticket">
      <div className="ticketPaper">
        <div className="ticketBody">
          <h1>{content.title}</h1>
          <p>
            {formatDate(memory.startsAt)}, {formatTime(memory.startsAt)}
            <br />
            {cues[0] && nameOfScenery(cues[0].sceneryKey)}
          </p>
          <p>{text.memory.promise}</p>
        </div>
        <button className="ticketStub" type="button" onClick={enter}>
          {text.memory.enter}
        </button>
      </div>
      <p className="ticketFoot">
        <Link href={wayBack.href}>{wayBack.label}</Link>
      </p>
    </div>
  );
}

function Interior({ stay: { memory, room }, wayBack }: { stay: Stay; wayBack: WayBack }) {
  const view = useStore(room.view);
  const { positionMilliseconds, pulse } = useStore(memory.store);
  const [isSoundOpen, setIsSoundOpen] = useState(false);
  const [isAwake, setIsAwake] = useAwakeScreen(view.phase === "inside" && view.segment?.kind !== "finished" && !view.isAsleep);
  if (view.phase !== "inside") return null;
  return (
    <>
      <header className="roomHeader">
        <Caption view={view} startsAt={null} />
        <div className="status">
          {pulse.audienceCount !== undefined && <span className="count">{text.memory.audience(pulse.audienceCount)}</span>}
          <button type="button" aria-pressed={view.isMuted} onClick={() => room.toggleMute()}>
            {view.isMuted ? text.room.unmute : text.room.mute}
          </button>
          <button type="button" aria-pressed={isSoundOpen} onClick={() => setIsSoundOpen(!isSoundOpen)}>
            {text.room.panels.sound}
          </button>
          <Link href={wayBack.href}>{text.room.leave}</Link>
        </div>
      </header>
      <PlaybackHint room={room} view={view} />
      <NightCurve memory={memory} position={positionMilliseconds} />
      {isSoundOpen && (
        <aside className="dock" aria-label={text.room.panels.sound}>
          <div className="dockHeader">
            <h2>{text.room.panels.sound}</h2>
            <button type="button" onClick={() => setIsSoundOpen(false)}>
              {text.room.closePanel}
            </button>
          </div>
          <SoundPanel room={room} isAwake={isAwake} onAwake={setIsAwake} hasPlayer={needsPlayer(memory.evening.content)} />
        </aside>
      )}
    </>
  );
}

/** The whole evening as the room felt it. Dragging along it goes to that minute. */
function NightCurve({ memory, position }: { memory: Memory; position: number }) {
  const { cues, content, moments } = memory.evening;
  const { durationMilliseconds, startsAt } = memory;
  const curve = useMemo(
    () => outline(warmthOf(moments, startsAt, durationMilliseconds, CURVE_COLUMNS)),
    [durationMilliseconds, moments, startsAt],
  );
  const songs = cues
    .filter(({ current }) => current.kind === "song")
    .map(({ current }) => ({
      key: current.segmentId,
      at: current.startsAtMilliseconds - startsAt,
      title: content.performances[current.performanceId ?? ""]?.title ?? "",
    }));
  const song = songs.findLast(({ at }) => at <= position);
  const reached = (position / durationMilliseconds) * CURVE_COLUMNS;
  return (
    <div className="nightCurve">
      <span>{formatLength(position)}</span>
      <div>
        <svg viewBox={`0 0 ${CURVE_COLUMNS} ${CURVE_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="reached">
              <rect width={reached} height={CURVE_HEIGHT} />
            </clipPath>
          </defs>
          <path className="ahead" d={curve} />
          <path className="heard" d={curve} clipPath="url(#reached)" />
          {songs.map(({ at, key }) => {
            const x = (at / durationMilliseconds) * CURVE_COLUMNS;
            return <line key={key} x1={x} x2={x} y1={0} y2={CURVE_HEIGHT} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        <input
          type="range"
          min={0}
          max={durationMilliseconds}
          step={STEP_MILLISECONDS}
          value={position}
          aria-label={text.memory.jump}
          // A time that changes every second would be read out every second.
          aria-valuetext={[song?.title, text.memory.minute(Math.floor(position / MINUTE_MILLISECONDS) + 1)]
            .filter(Boolean)
            .join(", ")}
          onChange={(event) => memory.jump(Number(event.target.value))}
        />
      </div>
      <span>{formatLength(durationMilliseconds)}</span>
    </div>
  );
}

function outline(warmth: number[]): string {
  const points = warmth.map((value, column) => `${column + 0.5} ${CURVE_HEIGHT * (1 - Math.max(QUIET, value))}`);
  return `M0 ${CURVE_HEIGHT} L${points.join(" L")} L${CURVE_COLUMNS} ${CURVE_HEIGHT} Z`;
}
