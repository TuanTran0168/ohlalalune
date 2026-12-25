"use client";

import { useEffect, useRef } from "react";

import { paintPoster } from "@/room/poster";
import type { SceneryKey } from "@/sceneries";

/** Painted shortly before it scrolls into sight: a long calendar has many. */
const AHEAD = "300px";

/** The inside of a place, so that the calendar shows where each evening is. */
export function PlacePoster({ accentColor, sceneryKey }: { sceneryKey: SceneryKey; accentColor: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let paintedWidth = 0;
    let isNear = false;
    const paint = () => {
      if (!isNear || element.clientWidth === paintedWidth) return;
      paintedWidth = element.clientWidth;
      paintPoster(element, sceneryKey, accentColor);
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
  }, [accentColor, sceneryKey]);
  return <canvas className="poster" ref={canvas} aria-hidden="true" />;
}
