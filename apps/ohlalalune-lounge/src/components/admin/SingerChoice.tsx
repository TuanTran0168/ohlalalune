"use client";

import { SINGERS } from "@ohlalalune/contracts";
import { useEffect, useRef } from "react";

import type { SingerKey } from "@/stage/performers/singerKey";
import { paintSingerPortrait } from "@/stage/performers/singerPortrait";
import { houseText } from "@/text/house";

const words = houseText.composer;

interface SingerChoiceProps {
  value: SingerKey | undefined;
  /** Nobody means that the house finds a voice that suits the song. */
  onChange(singer: SingerKey | undefined): void;
}

export function SingerChoice({ onChange, value }: SingerChoiceProps) {
  return (
    <div className="singerChoice">
      <label className="field">
        {words.singer}
        <select value={value ?? ""} onChange={(event) => onChange((event.target.value || undefined) as SingerKey | undefined)}>
          <option value="">{words.singerByHouse}</option>
          {SINGERS.map(({ key, name }) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {value && <SingerPortrait singerKey={value} />}
    </div>
  );
}

function SingerPortrait({ singerKey }: { singerKey: SingerKey }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) paintSingerPortrait(canvas.current, singerKey);
  }, [singerKey]);
  // The list next to it says who this is.
  return <canvas ref={canvas} className="singerPortrait" aria-hidden="true" />;
}
