import { seasonCalendar } from "@/components/common/useSeason";
import type { Evening } from "@/live/evening";
import { Room } from "@/stage/room/room";
import { text } from "@/text/vi";

import { recallSleep } from "./rememberedSleep";
import { recallVideoChoice } from "./rememberedVideoChoices";
import { recallVolumes } from "./rememberedVolumes";

export interface StageElements {
  canvas: HTMLCanvasElement;
  screen: HTMLElement;
  stage: HTMLElement;
}

/** Runs a room in these elements and keeps the page around it at its measures. */
export function openRoom(
  { canvas, screen, stage }: StageElements,
  evening: Evening,
  { mayHaveTwoRows = false } = {},
): { room: Room; close(): void } {
  const room = new Room(canvas, screen, evening, seasonCalendar.keyAt);
  const stopSeasons = seasonCalendar.follow();
  room.setVolumes(recallVolumes());
  room.sleepAt(recallSleep());
  room.setVideoPressable(recallVideoChoice("buttons"));
  room.setCaptions(recallVideoChoice("captions"));
  const resize = () => {
    const { actionBarHeight, hasTwoRows, headerHeight } = room.resize(stage.clientWidth, stage.clientHeight, mayHaveTwoRows);
    stage.parentElement?.style.setProperty("--bar", `${actionBarHeight}px`);
    stage.parentElement?.style.setProperty("--header", `${headerHeight}px`);
    stage.parentElement?.toggleAttribute("data-two-rows", hasTwoRows);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  // The signs outside are written with a font that may still be loading.
  void document.fonts.load("40px Playball", text.tagline).then(resize);
  return {
    room,
    close() {
      observer.disconnect();
      stopSeasons();
      room.dispose();
    },
  };
}
