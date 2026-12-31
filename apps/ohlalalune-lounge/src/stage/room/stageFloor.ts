import { CANDLE, type Color, CREAM, css, mix, WHITE } from "@/stage/drawing/color";
import { clamp } from "@/stage/drawing/numbers";

import type { Frame } from "./frame";

export interface FloorColors {
  back: Color;
  front: Color;
  lip: Color;
}

export function drawFloor({ brush, layout, mood, places }: Frame, colors: FloorColors): void {
  const { paint } = brush;
  const { centerX, halfStage, lipY, stageY, usable } = layout;
  const top = stageY - usable * 0.075;
  const floor = paint.createLinearGradient(0, top, 0, lipY);
  floor.addColorStop(0, css(mix(colors.back, mood.light, 0.1 * mood.stage)));
  floor.addColorStop(1, css(mix(colors.front, mood.light, 0.2 * mood.stage)));
  paint.fillStyle = floor;
  paint.beginPath();
  paint.moveTo(centerX - halfStage * 0.98, top);
  paint.lineTo(centerX + halfStage * 0.98, top);
  paint.lineTo(centerX + halfStage * 1.12, lipY);
  paint.lineTo(centerX - halfStage * 1.12, lipY);
  paint.closePath();
  paint.fill();
  brush.addLight(() => {
    if (places.singer) {
      const { size, x } = places.singer;
      brush.glow(
        x,
        stageY + usable * 0.006,
        size * 0.62,
        usable * 0.04,
        mix(mood.light, WHITE, 0.4),
        0.7 * mood.spot * mood.singer,
      );
    }
    brush.glow(centerX, stageY, halfStage * 1.1, usable * 0.06, mood.light, 0.35 * mood.stage);
  });
}

const lampCount = (width: number) => (width < 620 ? 5 : 8);
const trussHeight = (height: number) => Math.max(30, height * 0.06);

/** `lamplight` is what the sun leaves of the lamps, from 0 to 1. */
export function drawBeams({ brush, layout, mood, drift }: Frame, lamplight: number): void {
  const stage = mood.stage * lamplight;
  const { centerX, halfStage, height, stageY, usable, width } = layout;
  const count = lampCount(width);
  brush.addLight(() => {
    brush.glow(centerX - halfStage * 0.55, stageY * 0.55, halfStage * 0.8, stageY * 0.75, mood.light, 0.3 * stage);
    brush.glow(centerX + halfStage * 0.55, stageY * 0.55, halfStage * 0.8, stageY * 0.75, mood.secondLight, 0.28 * stage);
    for (let index = 0; index < count; index += 1) {
      const share = (index / (count - 1)) * 2 - 1;
      const target = centerX + share * halfStage * 0.35 + Math.sin(drift * 0.23 + index * 1.7) * halfStage * 0.3;
      const color = index % 2 ? mood.secondLight : mood.light;
      brush.beam(
        centerX + share * halfStage * 0.98,
        trussHeight(height),
        target,
        stageY,
        halfStage * 0.13,
        color,
        0.3 * stage * (1 - mood.house * 0.5),
      );
    }
    for (let index = 0; index < 7; index += 1) {
      const x = (((index * 0.37 + drift * 0.006 * (1 + (index % 3))) % 1.3) - 0.15) * width;
      const y = stageY * (0.4 + (index % 4) * 0.13) + Math.sin(drift * 0.15 + index) * 14;
      brush.glow(x, y, width * 0.26 + 90, usable * 0.13, mix(mood.light, CREAM, 0.4), 0.075 * stage);
    }
  });
}

export function drawLamps({ brush, layout, mood }: Frame): void {
  const { paint } = brush;
  const count = lampCount(layout.width);
  const y = trussHeight(layout.height);
  for (let index = 0; index < count; index += 1) {
    const x = layout.centerX + ((index / (count - 1)) * 2 - 1) * layout.halfStage * 0.98;
    paint.fillStyle = "#0b0406";
    paint.beginPath();
    paint.roundRect(x - 9, y - 22, 18, 24, 5);
    paint.fill();
    brush.addLight(() => brush.glow(x, y + 2, 26, 26, index % 2 ? mood.secondLight : mood.light, mood.stage));
  }
}

export function drawLip({ brush, layout, mood }: Frame, colors: FloorColors, ground: string): void {
  const { paint } = brush;
  const { centerX, halfStage, height, lipY, usable, width } = layout;
  const lipHeight = usable * 0.042;
  const lip = paint.createLinearGradient(0, lipY, 0, lipY + lipHeight);
  lip.addColorStop(0, css(mix(colors.lip, mood.light, 0.22 * mood.stage)));
  lip.addColorStop(1, css(mix(colors.lip, [10, 4, 6], 0.7)));
  paint.fillStyle = ground;
  paint.fillRect(0, lipY + lipHeight * 0.4, width, height);
  paint.fillStyle = lip;
  paint.fillRect(centerX - halfStage * 1.12, lipY, halfStage * 2.24, lipHeight + 3);
  const footlights = Math.max(4, Math.round(halfStage / 30));
  const warmth = clamp(mood.stage + mood.house * 0.5, 0, 1);
  for (let index = 0; index <= footlights; index += 1) {
    const x = centerX + ((index / footlights) * 2 - 1) * halfStage * 1.05;
    brush.dot(x, lipY + 5, 3, css(mix([70, 40, 30], [255, 226, 180], warmth)));
    brush.addLight(() => brush.glow(x, lipY + 3, 20, 14, CANDLE, 0.5 * mood.stage));
  }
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
