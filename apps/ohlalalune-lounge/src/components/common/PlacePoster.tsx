"use client";

import { useEffect, useRef } from "react";

import type { SceneryKey } from "@/stage/sceneries/names";
import type { SeasonKey } from "@/stage/seasons";
import type { ThemeKey } from "@/stage/themes/names";
import type { StageLook } from "@/stage/stageLook";

import { withPictures } from "./withPictures";

/** Painted shortly before it scrolls into sight: a long calendar has many. */
const AHEAD = "300px";

interface PlacePosterProps {
  sceneryKey: SceneryKey;
  accentColor: string;
  /** What the place is decorated for on that day. */
  seasonKey: SeasonKey | null;
  /** Nothing is painted until it is known. */
  themeKey: ThemeKey | null;
  /** What was decided about the stage. */
  look?: StageLook | undefined;
}

/** The inside of a place, so that the calendar shows where each evening is. */
export function PlacePoster({ accentColor, look, sceneryKey, seasonKey, themeKey }: PlacePosterProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      withPictures(({ paintPoster }) => {
        const element = canvas.current;
        if (!element) return null;
        let paintedWidth = 0;
        let isNear = false;
        const paint = () => {
          if (!themeKey || !isNear || element.clientWidth === paintedWidth) return;
          paintedWidth = element.clientWidth;
          paintPoster(element, { sceneryKey, accentColor, seasonKey, themeKey, look });
        };
        const sight = new IntersectionObserver(
          (entries) => {
            isNear = entries.at(-1)?.isIntersecting ?? false;
            paint();
          },
          { rootMargin: AHEAD },
        );
        const resizes = new ResizeObserver(paint);
        sight.observe(element);
        resizes.observe(element);
        return () => {
          sight.disconnect();
          resizes.disconnect();
        };
      }),
    [accentColor, look, sceneryKey, seasonKey, themeKey],
  );
  return <canvas className="poster" ref={canvas} aria-hidden="true" />;
}
