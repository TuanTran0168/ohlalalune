"use client";

import { useEffect, useRef } from "react";

import type { SceneryKey } from "@/stage/sceneries/names";

import { withPictures } from "./withPictures";

/** The entrance of a place. */
export function SceneryPicture({ accentColor, sceneryKey }: { sceneryKey: SceneryKey; accentColor: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(
    () =>
      withPictures(({ paintEntrance }) => {
        if (canvas.current) paintEntrance(canvas.current, sceneryKey, accentColor);
        return null;
      }),
    [accentColor, sceneryKey],
  );
  return <canvas className="sceneryPicture" ref={canvas} aria-hidden="true" />;
}
