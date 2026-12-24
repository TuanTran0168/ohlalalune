import type { CueSegment, RoomPulse, StageCue } from "@ohlalalune/contracts";
import { describe, expect, it } from "vitest";

import { Memory, warmthOf } from "@/live/memory";

const STARTS_AT = 1_800_000_000_000;
const segment = (segmentId: string, kind: CueSegment["kind"], at: number): CueSegment => ({
  segmentId,
  kind,
  startsAtMilliseconds: STARTS_AT + at,
});
const cue = (index: number, current: CueSegment): StageCue => ({ order: [3, 0, index], sceneryKey: "velvet_room", current });
const quiet: RoomPulse = { gestures: {} };
const quietAfterwards: RoomPulse = { audienceCount: 40, gestures: {} };
const clapping: RoomPulse = { audienceCount: 40, gestures: { clap: { rate: 0.8 } } };

function openMemory() {
  let local = 5_000;
  const memory = new Memory(
    {
      content: { showId: "show", title: "", mode: "once", scenes: {}, performances: {} },
      cues: [
        cue(0, segment("dark", "blackout", 0)),
        cue(1, segment("song", "song", 4_000)),
        cue(2, segment("end", "finished", 60_000)),
      ],
      moments: [{ atMilliseconds: STARTS_AT + 10_000, pulse: clapping }],
    },
    () => local,
  );
  const felt: RoomPulse[] = [];
  const seeks: [string, number][] = [];
  memory.listen({
    onPulse: (pulse) => felt.push(pulse),
    onSeek: ({ positionMilliseconds, segmentId }) => seeks.push([segmentId, positionMilliseconds]),
  });
  const pass = (milliseconds: number) => {
    local += milliseconds;
    memory.look();
  };
  return { memory, felt, seeks, pass };
}

const segmentOf = (memory: Memory) => memory.store.read().cue?.current.segmentId;

describe("Memory", () => {
  it("waits for the guest, then goes on by the clock of that night", () => {
    const { memory, pass } = openMemory();
    pass(9_000);
    expect(memory.serverNow()).toBe(STARTS_AT);
    memory.enter();
    pass(3_000 + 4_000);
    memory.leave();
    expect(segmentOf(memory)).toBe("song");
    expect(memory.store.read().positionMilliseconds).toBe(4_000);
  });

  it("lets the room clap when it did, once, and be quiet afterwards", () => {
    const { felt, memory, pass } = openMemory();
    memory.jump(9_900);
    pass(200);
    pass(200);
    expect(felt).toEqual([quiet, clapping]);
    pass(2_000);
    expect(felt).toEqual([quiet, clapping, quietAfterwards]);
  });

  it("goes to any minute, also back", () => {
    const { felt, memory, seeks } = openMemory();
    memory.jump(90_000);
    expect(segmentOf(memory)).toBe("end");
    memory.jump(10_500);
    memory.jump(10_600);
    expect(felt).toEqual([quietAfterwards, clapping, clapping]);
    expect(seeks).toEqual([
      ["end", 0],
      ["song", 6_500],
      ["song", 6_600],
    ]);
    memory.jump(0);
    expect(segmentOf(memory)).toBe("dark");
    expect(memory.store.read().pulse, "the applause stays where it was").toEqual(quiet);
  });
});

it("finds where the room was warmest", () => {
  const moments = [
    { atMilliseconds: 0, pulse: { gestures: { phone_light: { share: 0.5 } } } },
    { atMilliseconds: 2_000, pulse: clapping },
    { atMilliseconds: 9_000, pulse: { gestures: { toss_flower: { burst: 4 } } } },
    { atMilliseconds: 10_000, pulse: clapping },
  ];
  expect(warmthOf(moments, 0, 10_000, 2)).toEqual([0.8, 0]);
});
