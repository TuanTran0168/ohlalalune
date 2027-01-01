import { followLook, lookOf } from "@/components/common/useTheme";
import type { Evening } from "@/live/evening";
import { Room } from "@/stage/room/room";
import { findTheme } from "@/stage/themes";
import { text } from "@/text/vi";

import { lamplightOf } from "./lamplight";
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
  { mayHaveTwoRows = false, showId }: { mayHaveTwoRows?: boolean; showId: string },
): { room: Room; close(): void } {
  const room = new Room(canvas, screen, evening, lookOf(showId));
  const stopFollowing = followLook();
  const page = stage.parentElement;
  let wornLook = "";
  const stopDressing = room.view.subscribe(() => {
    const { accentColor, themeKey } = room.view.read();
    if (!page || !themeKey || !accentColor) return;
    const look = `${themeKey} ${accentColor}`;
    if (look === wornLook) return;
    wornLook = look;
    page.dataset.theme = themeKey;
    for (const [name, value] of Object.entries(lamplightOf(accentColor))) {
      if (findTheme(themeKey).hasButtonsInLamplight) page.style.setProperty(name, value);
      else page.style.removeProperty(name);
    }
  });
  room.setVolumes(recallVolumes());
  room.sleepAt(recallSleep());
  room.setVideoPressable(recallVideoChoice("buttons"));
  room.setCaptions(recallVideoChoice("captions"));
  const resize = () => {
    const { actionBarHeight, hasTwoRows, headerHeight } = room.resize(stage.clientWidth, stage.clientHeight, mayHaveTwoRows);
    page?.style.setProperty("--bar", `${actionBarHeight}px`);
    page?.style.setProperty("--header", `${headerHeight}px`);
    page?.toggleAttribute("data-two-rows", hasTwoRows);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  // The signs outside are written with a font that may still be loading.
  void document.fonts.load("40px Playball", text.tagline).then(resize);
  return {
    room,
    close() {
      observer.disconnect();
      stopFollowing();
      stopDressing();
      room.dispose();
    },
  };
}
