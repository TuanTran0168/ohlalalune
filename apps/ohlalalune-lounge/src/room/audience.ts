import { CANDLE, type Color, css, mix } from "@/drawing/color";
import { clamp, FULL_TURN } from "@/drawing/numbers";
import { createRandom } from "@/drawing/random";

import type { Frame } from "./frame";
import type { Layout } from "./layout";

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

const BODY = "M-2.4 4.6C-2.4 2.1-1.5 1.7-.5 1.35L-.42.6H.42L.5 1.35C1.5 1.7 2.4 2.1 2.4 4.6Z";
const HEADS = [
  "M-.86-.1A.86 1.05 0 1 1 .86-.1C.86.7.45 1 0 1S-.86.7-.86-.1Z",
  "M-.88-.05A.88 1.05 0 1 1 .88-.05C.88.75.45 1 0 1S-.88.75-.88-.05ZM-.42-1.35A.42.42 0 1 1 .42-1.35A.42.42 0 1 1-.42-1.35Z",
  "M-.96-.05A.96 1.12 0 1 1 .96-.05C1 .9 1.12 1.7 1.05 2.5H-1.05C-1.12 1.7-1 .9-.96-.05Z",
  "M-1-.05A1 1.1 0 1 1 1-.05C1.05.5 1.1.9.95 1.2H-.95C-1.1.9-1.05.5-1-.05Z",
];

/**
 * The silhouettes between the guest and the stage. They are decoration: how many
 * people are really here is said in numbers, never by counting heads.
 */
export class Audience {
  private readonly shapes = HEADS.map((head) => new Path2D(BODY + head));
  private silhouettes: Silhouette[] = [];

  seat(layout: Layout, seed: number): void {
    const random = createRandom(seed);
    this.silhouettes = [];
    for (let row = 0; row < ROWS; row += 1) {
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
          hair: Math.floor(random() * HEADS.length),
          offset: random() * FULL_TURN,
          eager: random(),
          lean: (index % 2 ? -1 : 1) * random() * 0.09,
        };
        const isEmpty = random() < EMPTY_CHAIRS;
        // Nobody sits right in front of the guest.
        const blocksTheView = row === ROWS - 1 && Math.abs(silhouette.x - layout.centerX) < size * 3.2;
        if (!isEmpty && !blocksTheView) this.silhouettes.push(silhouette);
      }
    }
  }

  draw(frame: Frame): void {
    const { mood } = frame;
    const rim = mix(mood.light, CANDLE, mood.house);
    const rimAlpha = clamp(0.2 + mood.stage * 0.55 + mood.house * 0.35, 0, 1);
    let row = -1;
    for (const silhouette of this.silhouettes) {
      if (silhouette.row !== row) {
        row = silhouette.row;
        drawCandles(frame, silhouette);
      }
      this.drawSilhouette(frame, silhouette, rim, rimAlpha * (1 - silhouette.depth * 0.45));
    }
  }

  private drawSilhouette(frame: Frame, person: Silhouette, rim: Color, rimAlpha: number): void {
    const { brush, mood, seconds, isMotionReduced } = frame;
    const { paint } = brush;
    const isStill = isMotionReduced;
    const swing = 0.045 * mood.groove + 0.1 * mood.sway;
    const sway = isStill ? 0 : Math.sin((mood.beat * Math.PI) / 2 + person.offset * 0.25) * swing;
    const isClapping = person.eager < mood.applause;
    const holdsPhone = person.eager > 1 - mood.phones;
    const clap = isStill ? 0 : Math.abs(Math.sin(seconds * 9 + person.offset));
    const shape = this.shapes[person.hair];
    if (!shape) return;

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

function drawCandles({ brush, layout, drift, isMotionReduced }: Frame, { row, depth, size }: Silhouette): void {
  const { paint } = brush;
  for (let index = 0; index < CANDLES_PER_ROW; index += 1) {
    const x = ((index + (row % 2) * 0.5 + 0.2) / 6.5) * layout.width;
    const y = layout.lipY + layout.usable * (0.062 + depth * 0.155) + size;
    const flicker = isMotionReduced ? 1 : 1 + Math.sin(drift * 7 + index * 3 + row) * 0.07;
    brush.addLight(() => brush.glow(x, y, size * 5 * flicker, size * 3.6, CANDLE, 0.5));
    paint.fillStyle = "#ffd9a3";
    paint.beginPath();
    paint.ellipse(x, y, size * 0.2, size * 0.36 * flicker, 0, 0, FULL_TURN);
    paint.fill();
  }
}
