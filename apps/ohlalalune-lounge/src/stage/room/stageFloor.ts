import { CANDLE, type Color, CREAM, css, mix, WHITE } from "@/stage/drawing/color";
import { clamp } from "@/stage/drawing/numbers";

import type { Frame } from "./frame";
import type { Layout } from "./layout";

/** How far the singer stands in front of the middle of the stage, as a share of the height. */
export const SINGER_IN_FRONT = 0.03;

export interface FloorColors {
  back: Color;
  front: Color;
  lip: Color;
}

/** A polished floor is darker than its wood, and shows who stands on it. */
const POLISHED = { back: 0.38, front: 0.62 };
const NIGHT: Color = [8, 3, 8];
/** Where the floor begins and ends, as shares of the height, and how wide it is there in halves of the stage. */
const FLOOR = { behind: 0.075, back: 1.02, front: 1.18 };

export function drawFloor({ brush, layout, mood, places }: Frame, { colors, daylight = 0 }: FloorLook): void {
  const { paint } = brush;
  const { centerX, halfStage, stageY, usable } = layout;
  const edge = floorEdge(layout);
  const top = stageY - usable * FLOOR.behind;
  const polish = (share: number) => share + (1 - share) * daylight;
  const floor = paint.createLinearGradient(0, top, 0, edge);
  floor.addColorStop(0, css(mix(mix(NIGHT, colors.back, polish(POLISHED.back)), mood.light, 0.08 * mood.stage)));
  floor.addColorStop(1, css(mix(mix(NIGHT, colors.front, polish(POLISHED.front)), mood.light, 0.14 * mood.stage)));
  paint.fillStyle = floor;
  paint.beginPath();
  paint.moveTo(centerX - halfStage * FLOOR.back, top);
  paint.lineTo(centerX + halfStage * FLOOR.back, top);
  paint.lineTo(centerX + halfStage * FLOOR.front, edge);
  paint.lineTo(centerX - halfStage * FLOOR.front, edge);
  paint.closePath();
  paint.fill();
  brush.addLight(() => {
    if (places.singer) {
      const { size, x } = places.singer;
      brush.glow(
        x,
        stageY + usable * SINGER_IN_FRONT,
        size * 0.8,
        usable * 0.05,
        mix(mood.light, WHITE, 0.4),
        0.7 * mood.spot * mood.singer,
      );
    }
    brush.glow(centerX, stageY, halfStage * 1.15, usable * 0.07, mood.secondLight, 0.34 * mood.stage);
  });
}

export interface FloorLook {
  colors: FloorColors;
  daylight?: number | undefined;
}

/** Where the stage ends, towards the guests. */
export const floorEdge = ({ lipY, usable }: Layout) => lipY + usable * 0.012;

interface Beam {
  /** From the middle, in halves of the stage. */
  from: number;
  to: number;
  spread: number;
  strength: number;
  isAir?: boolean;
}

/** On each side. The cool ones are outside, so that the warm light belongs to the singer. */
const BEAMS: readonly Beam[] = [
  { from: 1.02, to: 0.5, spread: 0.26, strength: 0.42, isAir: true },
  { from: 0.64, to: 0.8, spread: 0.22, strength: 0.34 },
  { from: 0.34, to: 0.16, spread: 0.19, strength: 0.26 },
];
const ABOVE_WINDOW = 14;
const DUST_CLOUDS = 5;

/** `lamplight` is what the sun leaves of the lamps, from 0 to 1. `air` is the colour of the haze at the sides. */
export function drawBeams({ brush, layout, mood, drift }: Frame, lamplight: number, air: Color): void {
  const stage = mood.stage * lamplight;
  const { centerX, halfStage, singerSize, stageY, usable, width } = layout;
  const strength = stage * (1 - mood.house * 0.5);
  brush.addLight(() => {
    brush.glow(centerX, stageY - singerSize * 0.5, singerSize * 1.7, singerSize * 1.3, mood.secondLight, 0.3 * stage);
    for (const side of [-1, 1]) {
      brush.glow(centerX + side * halfStage * 1.05, stageY * 0.5, halfStage * 0.95, stageY * 0.85, air, 0.34 * stage);
      BEAMS.forEach(({ from, isAir = false, spread, strength: own, to }, index) => {
        const wander = Math.sin(drift * 0.23 + index * 1.7 + side) * 0.16;
        const target = centerX + (side * to + wander) * halfStage;
        const color = isAir ? mix(air, WHITE, 0.25) : index % 2 ? mood.secondLight : mood.light;
        brush.beam(centerX + side * from * halfStage, -ABOVE_WINDOW, target, stageY, halfStage * spread, color, own * strength);
      });
    }
    for (let index = 0; index < DUST_CLOUDS; index += 1) {
      const x = (((index * 0.37 + drift * 0.006 * (1 + (index % 3))) % 1.3) - 0.15) * width;
      const y = stageY * (0.4 + (index % 4) * 0.13) + Math.sin(drift * 0.15 + index) * 14;
      brush.glow(x, y, width * 0.26 + 90, usable * 0.13, mix(mood.light, CREAM, 0.4), 0.06 * stage);
    }
  });
}

/** The edge of the stage is one thin line of light, and the room begins in the dark below it. */
export function drawLip({ brush, layout, mood }: Frame, ground: string): void {
  const { paint } = brush;
  const { centerX, halfStage, height, usable, width } = layout;
  const edge = floorEdge(layout);
  const reach = halfStage * FLOOR.front;
  paint.fillStyle = ground;
  paint.fillRect(0, edge, width, height);
  const warmth = clamp(mood.stage + mood.house * 0.5, 0, 1);
  const line = paint.createLinearGradient(centerX - reach, 0, centerX + reach, 0);
  line.addColorStop(0, css(CANDLE, 0));
  line.addColorStop(0.5, css(mix(CANDLE, CREAM, 0.6), 0.95 * warmth));
  line.addColorStop(1, css(CANDLE, 0));
  paint.fillStyle = line;
  paint.fillRect(centerX - reach, edge - 1, reach * 2, 2);
  brush.addLight(() => brush.glow(centerX, edge + 1, halfStage * 1.1, usable * 0.045, CANDLE, 0.42 * mood.stage));
}

export function drawHouseLight({ brush, layout, mood }: Frame, house: Color): void {
  const { centerX, halfStage, lipY, usable, width } = layout;
  brush.addLight(() => {
    for (const side of [-1, 1]) {
      brush.glow(centerX + side * Math.min(width * 0.47, halfStage * 1.25), usable * 0.4, 170, 230, house, 0.5 * mood.house);
    }
    brush.glow(centerX, usable * 0.9, width * 0.75, usable * 0.4, house, 0.2 * mood.house + 0.05);
    brush.glow(centerX, lipY, halfStage * 1.3, usable * 0.2, mood.light, 0.2 * mood.stage);
  });
}
