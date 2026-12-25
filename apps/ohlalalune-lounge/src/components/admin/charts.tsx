import type { CSSProperties, PointerEvent, ReactNode } from "react";

const VIEW_WIDTH = 1_000;
const VIEW_HEIGHT = 100;
const FULL_PERCENT = 100;
const NICE_STEPS = [1, 2, 5, 10];

/** The top of an axis: a number that people can halve in their heads. */
export function niceMaximum(values: number[]): number {
  const largest = Math.max(...values, 0);
  if (largest === 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(largest));
  return magnitude * (NICE_STEPS.find((step) => step * magnitude >= largest) ?? 10);
}

/** What several plots show together: one moment, chosen with any of them. */
export interface Reading {
  count: number;
  /** Null until somebody points at a plot. */
  index: number | null;
  onIndex(index: number): void;
}

interface PlotProps {
  title: string;
  /** Written at the top line. The bottom line is always nothing. */
  maximum: string;
  reading: Reading;
  /** With it the plot is also read with the arrow keys. One of several is enough. */
  valueText?: string | undefined;
  children: ReactNode;
}

/** A plot that is read by pointing at it anywhere, not only at its thin marks. */
export function Plot({ children, maximum, reading, title, valueText }: PlotProps) {
  const point = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - left) / width) * reading.count);
    reading.onIndex(Math.min(reading.count - 1, Math.max(0, index)));
  };
  return (
    <figure className="plot">
      <figcaption>
        <span>{title}</span>
        <span>{maximum}</span>
      </figcaption>
      <div className="plotArea" onPointerDown={point} onPointerMove={point}>
        {children}
        {reading.index !== null && (
          <span className="crosshair" style={{ left: `${((reading.index + 0.5) / reading.count) * FULL_PERCENT}%` }} />
        )}
        {valueText !== undefined && (
          <input
            type="range"
            min={0}
            max={reading.count - 1}
            value={reading.index ?? reading.count - 1}
            aria-label={title}
            aria-valuetext={valueText}
            onChange={(event) => reading.onIndex(Number(event.target.value))}
          />
        )}
      </div>
    </figure>
  );
}

export function Columns({ chosen, maximum, values }: { values: number[]; maximum: number; chosen: number | null }) {
  return (
    <div className="columns" style={{ "--count": values.length } as CSSProperties} aria-hidden="true">
      {values.map((value, index) => (
        <span
          key={index}
          data-chosen={index === chosen || undefined}
          style={{ height: `${(value / maximum) * FULL_PERCENT}%` }}
        />
      ))}
    </div>
  );
}

export function Line({ marks = [], maximum, values }: { values: number[]; maximum: number; marks?: number[] }) {
  const points = values.map(
    (value, index) => `${((index + 0.5) / values.length) * VIEW_WIDTH} ${VIEW_HEIGHT * (1 - value / maximum)}`,
  );
  const line = points.join(" L");
  return (
    <svg className="line" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      {marks.map((share) => (
        <line key={share} x1={share * VIEW_WIDTH} x2={share * VIEW_WIDTH} y1={0} y2={VIEW_HEIGHT} />
      ))}
      <path className="under" d={`M0 ${VIEW_HEIGHT} L${line} L${VIEW_WIDTH} ${VIEW_HEIGHT} Z`} />
      <path className="over" d={`M${line}`} />
    </svg>
  );
}
