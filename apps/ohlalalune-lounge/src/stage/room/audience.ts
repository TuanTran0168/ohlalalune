import { CANDLE, type Color, css, mix } from "@/stage/drawing/color";
import { clamp, FULL_TURN } from "@/stage/drawing/numbers";
import { createRandom } from "@/stage/drawing/random";

import type { Frame } from "./frame";
import type { Layout } from "./layout";
import { PERSON_SHAPES, personShape } from "./person";

interface Silhouette {
  x: number;
  y: number;
  size: number;
  row: number;
  depth: number;
  hair: number;
  offset: number;
  eager: number;
  lean: number;
}

const ROWS = 4;
const CANDLES_PER_ROW = 7;
const EMPTY_CHAIRS = 0.1;
const SEEDS_APART = 7919;
/** Every person joins in a little after the one before them, not all at once. */
const JOINING_STEEPNESS = 5;
const EVERYBODY_AT = 1.2;

/**
 * The silhouettes between the guest and the stage. They are decoration: how many
 * people are really here is said in numbers, never by counting heads.
 */
export class Audience {
  private silhouettes: Silhouette[] = [];

  seat(layout: Layout, seed: number): void {
    this.silhouettes = [];
    for (let row = 0; row < ROWS; row += 1) {
      // A window that gets wider shows more people, and leaves the others where they are.
      const random = createRandom(seed + row * SEEDS_APART);
      const depth = row / (ROWS - 1);
      const size = layout.usable * (0.017 + depth * 0.021);
      const y = layout.lipY + layout.usable * (0.052 + depth * 0.155);
      const spacing = size * 5.3;
      const count = Math.ceil(layout.width / spacing) + 1;
      for (let index = 0; index < count; index += 1) {
        const silhouette: Silhouette = {
          x: (index + (row % 2) * 0.5 - 0.3) * spacing + (random() - 0.5) * size * 1.7,
          y: y + (random() - 0.5) * size * 0.8,
          size,
          row,
          depth,
          hair: Math.floor(random() * PERSON_SHAPES),
          offset: random() * FULL_TURN,
          eager: random(),
          lean: (index % 2 ? -1 : 1) * random() * 0.09,
        };
        const isEmpty = random() < EMPTY_CHAIRS;
        if (!isEmpty) this.silhouettes.push(silhouette);
      }
    }
  }

  /** Rows behind the guest are not seen, and nobody sits where their own table is. */
  draw(frame: Frame, rowsAhead: number, clearing: { from: number; to: number }): void {
    const { mood } = frame;
    const rim = mix(mood.light, CANDLE, mood.house);
    const rimAlpha = clamp(0.2 + mood.stage * 0.55 + mood.house * 0.35, 0, 1);
    let row = -1;
    for (const silhouette of this.silhouettes) {
      const presence = clamp(rowsAhead - silhouette.row, 0, 1);
      if (presence < 0.01) break;
      if (silhouette.row !== row) {
        row = silhouette.row;
        drawCandles(frame, silhouette, presence);
      }
      const isInTheWay = row === ROWS - 1 && silhouette.x > clearing.from && silhouette.x < clearing.to;
      if (isInTheWay) continue;
      frame.brush.paint.globalAlpha = presence;
      this.drawSilhouette(frame, silhouette, rim, rimAlpha * (1 - silhouette.depth * 0.45));
      frame.brush.paint.globalAlpha = 1;
    }
  }

  private drawSilhouette(frame: Frame, person: Silhouette, rim: Color, rimAlpha: number): void {
    const { brush, mood, seconds, isMotionReduced } = frame;
    const { paint } = brush;
    const isStill = isMotionReduced;
    const order = person.offset / FULL_TURN;
    const joins = clamp((mood.sway * EVERYBODY_AT - order) * JOINING_STEEPNESS, 0, 1);
    const swing = 0.045 * mood.groove + 0.1 * joins;
    const sway = isStill ? 0 : Math.sin((mood.beat * Math.PI) / 2 + person.offset * 0.25) * swing;
    const isClapping = person.eager < mood.applause;
    const holdsPhone = person.eager > 1 - mood.phones;
    const clap = isStill ? 0 : Math.abs(Math.sin(seconds * 9 + person.offset));
    const shape = personShape(person.hair).whole;

    paint.save();
    paint.translate(person.x + sway * person.size * 5, person.y - (isClapping ? clap * person.size * 0.12 : 0));
    paint.rotate(person.lean + sway);
    paint.scale(person.size, person.size);
    const dark = mix([34, 13, 19], [13, 5, 8], person.depth);
    const lit = mix(dark, [96, 48, 42], mood.house * 0.55);
    if (holdsPhone || (isClapping && person.eager < 0.45)) {
      const open = isClapping ? clap * 0.5 : 0;
      paint.strokeStyle = css(lit);
      paint.lineWidth = 0.52;
      paint.lineCap = "round";
      paint.lineJoin = "round";
      paint.beginPath();
      paint.moveTo(1.7, 2.6);
      paint.lineTo(1.85, 0.3);
      paint.lineTo(holdsPhone ? 1.25 : 0.25 + open, -1.7);
      if (!holdsPhone) {
        paint.moveTo(-1.7, 2.6);
        paint.lineTo(-1.85, 0.3);
        paint.lineTo(-0.25 - open, -1.7);
      }
      paint.stroke();
    }
    paint.translate(0, -0.1);
    paint.fillStyle = css(mix(dark, rim, 0.85), rimAlpha);
    paint.fill(shape);
    paint.translate(0, 0.1);
    paint.fillStyle = css(lit);
    paint.fill(shape);
    if (holdsPhone) {
      paint.fillStyle = "#1c1014";
      paint.fillRect(0.9, -2.9, 0.75, 1.3);
      brush.dot(1.27, -2.5, 0.2, "#fffaf0");
    }
    paint.restore();
    if (holdsPhone) {
      const reach = person.size * 2.3;
      brush.addLight(() =>
        brush.glow(person.x + person.size * 1.27, person.y - person.size * 2.5, reach, reach, [255, 240, 214], 0.55),
      );
    }
  }
}

function drawCandles({ brush, layout, drift, isMotionReduced }: Frame, { row, depth, size }: Silhouette, presence: number): void {
  const { paint } = brush;
  for (let index = 0; index < CANDLES_PER_ROW; index += 1) {
    const x = ((index + (row % 2) * 0.5 + 0.2) / 6.5) * layout.width;
    const y = layout.lipY + layout.usable * (0.062 + depth * 0.155) + size;
    const flicker = isMotionReduced ? 1 : 1 + Math.sin(drift * 7 + index * 3 + row) * 0.07;
    brush.addLight(() => brush.glow(x, y, size * 5 * flicker, size * 3.6, CANDLE, 0.5 * presence));
    paint.globalAlpha = presence;
    paint.fillStyle = "#ffd9a3";
    paint.beginPath();
    paint.ellipse(x, y, size * 0.2, size * 0.36 * flicker, 0, 0, FULL_TURN);
    paint.fill();
    paint.globalAlpha = 1;
  }
}
