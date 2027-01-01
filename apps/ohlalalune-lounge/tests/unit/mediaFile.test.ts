import { describe, expect, it } from "vitest";

import { MediaFile } from "@/playback/mediaFile";
import type { SoundDesk } from "@/playback/soundDesk";

/** As much of a media element as a recording touches before it is played. */
class PretendedElement extends EventTarget {
  preload = "";
  src = "";
  currentTime = 3.6;
  loaded: [number, number][] = [];

  get buffered() {
    return {
      length: this.loaded.length,
      start: (index: number) => this.loaded[index]?.[0] ?? 0,
      end: (index: number) => this.loaded[index]?.[1] ?? 0,
    };
  }
}

const desk = { stage: {}, context: { createMediaElementSource: () => ({ connect: () => {} }) } } as unknown as SoundDesk;

function open(loaded: [number, number][]) {
  const element = new PretendedElement();
  element.loaded = loaded;
  const listener = { onStateChange: () => {}, onFailure: () => {} };
  const recording = new MediaFile(element as unknown as HTMLMediaElement, "/media/song.mp4", undefined, desk, listener);
  return { element, recording };
}

describe("a recording that stands still", () => {
  it("waits for the computer when the rest of the song is there", () => {
    const { element, recording } = open([[0, 24]]);
    element.dispatchEvent(new Event("playing"));
    expect(recording.isStarved).toBe(false);
    element.dispatchEvent(new Event("waiting"));
    expect(recording.isStarved).toBe(true);
  });

  it.each([
    ["nothing is loaded yet", []],
    ["the network is behind", [[0, 3.7]]],
    ["only another part is loaded", [[10, 24]]],
  ] as [string, [number, number][]][])("waits for the network when %s", (_, loaded) => {
    const { element, recording } = open(loaded);
    element.dispatchEvent(new Event("waiting"));
    expect(recording.isStarved).toBe(false);
  });
});
