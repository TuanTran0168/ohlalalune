import { CANDLE, type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Canvas } from "@/stage/sceneries/scenery";

import type { Frame } from "./frame";
import type { Layout } from "./layout";

const MIDDLE: Color = [255, 228, 180];
const BODY: Color = [250, 186, 112];
const EDGE: Color = [206, 104, 52];
const SPOT: Color = [150, 70, 36];
const SPOTS = 9;
const GLOW: Color = [255, 150, 74];
/** In sizes of the singer. */
const RADIUS = 0.56;
const ABOVE_STAGE = 0.68;
const GLOW_RADIUS = 2.1;

export const houseMoonAt = ({ centerX, singerSize, stageY }: Layout) => ({
  x: centerX,
  y: stageY - singerSize * ABOVE_STAGE,
  radius: singerSize * RADIUS,
});

/** The moon of the house, which its name and its logo speak of: a disc of light on the wall behind the singer. */
export function paintHouseMoon({ layout, paint, random }: Canvas): void {
  const { radius, x, y } = houseMoonAt(layout);
  const disc = paint.createRadialGradient(x - radius * 0.25, y - radius * 0.3, radius * 0.05, x, y, radius);
  disc.addColorStop(0, css(MIDDLE, 0.95));
  disc.addColorStop(0.55, css(BODY, 0.76));
  disc.addColorStop(1, css(EDGE, 0.54));
  paint.fillStyle = disc;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
  paint.globalCompositeOperation = "source-atop";
  for (let spot = 0; spot < SPOTS; spot += 1) {
    const turn = random() * FULL_TURN;
    const away = Math.sqrt(random()) * radius * 0.8;
    const size = radius * (0.1 + random() * 0.24);
    const [spotX, spotY] = [x + Math.cos(turn) * away, y + Math.sin(turn) * away];
    const shade = paint.createRadialGradient(spotX, spotY, 0, spotX, spotY, size);
    shade.addColorStop(0, css(SPOT, 0.22));
    shade.addColorStop(1, css(SPOT, 0));
    paint.fillStyle = shade;
    paint.fillRect(spotX - size, spotY - size, size * 2, size * 2);
  }
  paint.globalCompositeOperation = "source-over";
}

/** It is switched on with the lamps of the stage, and off for a screen. */
export function drawHouseMoon({ brush, layout, mood, theme }: Frame, moon: HTMLCanvasElement): void {
  const light = mood.stage * (1 - mood.screen);
  if (light <= 0) return;
  const { radius, x, y } = houseMoonAt(layout);
  brush.addLight(() =>
    brush.glow(x, y, radius * GLOW_RADIUS, radius * GLOW_RADIUS, mix(GLOW, mix(mood.light, CANDLE, 0.5), 0.35), 0.5 * light),
  );
  const { paint } = brush;
  paint.globalAlpha = Math.min(1, theme.moon.brightness * light);
  paint.drawImage(moon, 0, 0, layout.width, layout.stageY);
  paint.globalAlpha = 1;
}
