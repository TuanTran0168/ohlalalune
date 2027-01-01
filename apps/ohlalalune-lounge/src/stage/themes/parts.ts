/** What the flat themes have in common. They differ in their colours. */
import { type Color, css, mix } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";
import { houseMoonAt } from "@/stage/room/houseMoon";
import { floorEdge, SINGER_IN_FRONT } from "@/stage/room/stageFloor";
import type { Canvas } from "@/stage/sceneries/scenery";

const ARCHED = 0.028;
/** What is left of the colours while the lamps are out. */
const WITHOUT_LAMPS = 0.16;

interface TrayColors {
  top: Color;
  rim: Color;
  /** Where the singer stands. */
  spot: Color;
  dark: Color;
}

/** A floor of one colour that curves towards the guests, with a round place for the singer. */
export const drawTray =
  ({ dark, rim, spot, top }: TrayColors) =>
  ({ brush, layout, mood, places }: Frame): void => {
    const { paint } = brush;
    const { centerX, stageY, usable, width } = layout;
    const edge = floorEdge(layout);
    const light = WITHOUT_LAMPS + (1 - WITHOUT_LAMPS) * mood.stage;
    const arch = (color: Color, y: number, rise: number) => {
      paint.fillStyle = css(mix(dark, color, light));
      paint.beginPath();
      paint.moveTo(0, y + rise);
      paint.quadraticCurveTo(centerX, y - rise, width, y + rise);
      paint.lineTo(width, edge + 2);
      paint.lineTo(0, edge + 2);
      paint.closePath();
      paint.fill();
    };
    arch(top, stageY - usable * 0.052, usable * ARCHED);
    arch(rim, stageY + usable * 0.045, usable * ARCHED * 0.5);
    if (!places.singer) return;
    const { size, x } = places.singer;
    paint.globalAlpha = mood.spot * mood.singer;
    paint.fillStyle = css(spot);
    paint.beginPath();
    paint.ellipse(x, stageY + usable * SINGER_IN_FRONT, size * 0.42, usable * 0.018, 0, 0, FULL_TURN);
    paint.fill();
    paint.globalAlpha = 1;
  };

/** Flat colours show no beams. The stage only gets a little warmer. */
export const drawWarmth =
  (color: Color, strength: number) =>
  ({ brush, layout: { centerX, singerSize, stageY }, mood }: Frame): void =>
    brush.addLight(() =>
      brush.glow(centerX, stageY - singerSize * 0.6, singerSize * 1.9, singerSize * 1.5, color, strength * mood.stage),
    );

/** A painted moon is opaque, already while the last lamps come on. */
export const PAINTED_MOON = 1.7;

/** Fills the moon of the house, and then draws on it and nowhere else. */
export function paintDisc(
  { layout, paint }: Canvas,
  fill: string | CanvasGradient,
  drawOn: (x: number, y: number, radius: number) => void,
): void {
  const { radius, x, y } = houseMoonAt(layout);
  paint.save();
  paint.fillStyle = fill;
  paint.beginPath();
  paint.arc(x, y, radius, 0, FULL_TURN);
  paint.fill();
  paint.clip();
  drawOn(x, y, radius);
  paint.restore();
}
