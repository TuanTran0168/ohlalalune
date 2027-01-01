import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { clamp, FULL_TURN } from "@/stage/drawing/numbers";
import { createRandom } from "@/stage/drawing/random";
import { halo } from "@/stage/sceneries/pieces";

import { hangAlong, paintBranch, scaleOf } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

const CANDLE_IN_PUMPKIN: Color = [255, 168, 70];
const BARK = "#6a5470";
const PAPER = "#4d3a68";
const STEM = "#5d6b34";
const THREAD = "#e8dff055";
const BAT_DISTANCE = 96;
const BAT_SIZE = 13;
const RIBS = [-0.66, 0.66, -0.34, 0.34, 0] as const;

/** From the largest at the back to the small one in front: where, and how large. */
const PILE = [
  [-0.1, 0, 0.235],
  [0.2, 0, 0.155],
  [-0.06, 0.34, 0.15],
] as const;

export const halloween: SeasonArt = {
  /** Carved pumpkins on one side, and a bare tree that guards one on the other. */
  paintProp(paint, { ground, height, side, x }, random) {
    const bulbs: Bulb[] = [];
    const pumpkin = (shiftX: number, lift: number, size: number, isGrinning: boolean) => {
      const [pumpkinX, pumpkinY] = [x + shiftX * height, ground - lift * height - size * height * 0.8];
      paintPumpkin(paint, pumpkinX, pumpkinY, size * height, isGrinning);
      bulbs.push({ x: pumpkinX, y: pumpkinY, radius: size * height * 0.32, color: CANDLE_IN_PUMPKIN });
    };
    if (side === "left") {
      for (const [index, [shiftX, lift, size]] of PILE.entries()) pumpkin(shiftX, lift, size, index !== 1);
      return bulbs;
    }
    const root = { x, y: ground, angle: -FULL_TURN / 4 + 0.1, length: height * 0.34, width: height * 0.06, forks: 4 };
    const tips: [number, number][] = [];
    paintBranch(paint, random, root, BARK, (tipX, tipY) => tips.push([tipX, tipY]));
    for (const [tipX, tipY] of tips.filter((_, index) => index % 9 === 5))
      paintBat(paint, tipX, tipY, height * 0.045, 0.4, PAPER);
    pumpkin(0.15, 0, 0.15, true);
    return bulbs;
  },

  /** Paper bats and small pumpkins, and a cobweb in each corner. */
  paintGarland(paint, layout, random) {
    const scale = scaleOf(layout);
    const bulbs: Bulb[] = [];
    for (const side of [0, 1]) paintCobweb(paint, side * layout.width, side ? -1 : 1, Math.min(120 * scale, layout.width * 0.16));
    hangAlong(paint, layout, random, { distance: BAT_DISTANCE, size: BAT_SIZE, scale }, (x, y, size, index) => {
      if (index % 3 === 1) {
        paintPumpkin(paint, x, y, size * 0.85, true);
        bulbs.push({ x, y, radius: size * 0.3, color: CANDLE_IN_PUMPKIN });
      } else paintBat(paint, x, y, size, 0.2 + random() * 0.4, PAPER);
    });
    return bulbs;
  },

  /** A few bats cross the sky, far away and never fast. */
  drawAir({ brush: { paint }, drift, layout }) {
    const scale = scaleOf(layout);
    for (const bat of FLIGHT) {
      const way = (bat.start + drift * bat.speed) % 1;
      const x = (way * 1.2 - 0.1) * layout.width;
      const y = (bat.height + Math.sin(drift * 0.5 + bat.start * 9) * 0.025) * layout.lipY;
      paintBat(paint, x, y, bat.size * scale, Math.sin(drift * bat.beat + bat.start * 9), "#1a1226bb");
    }
  },
};

const random = createRandom(3110);
const FLIGHT = Array.from({ length: 6 }, () => ({
  start: random(),
  height: 0.16 + random() * 0.3,
  speed: 0.012 + random() * 0.01,
  size: 7 + random() * 6,
  beat: 5 + random() * 2,
}));

function paintPumpkin(paint: Paint, x: number, y: number, size: number, isGrinning: boolean): void {
  halo(paint, x, y, size * 2.2, CANDLE_IN_PUMPKIN, 0.3);
  for (const rib of RIBS) {
    const ribX = x + rib * size;
    const skin = paint.createRadialGradient(ribX - size * 0.1, y - size * 0.35, 0, ribX, y, size);
    skin.addColorStop(0, "#ffb04a");
    skin.addColorStop(0.55, "#e06f1e");
    skin.addColorStop(1, "#8c3510");
    paint.fillStyle = skin;
    paint.beginPath();
    paint.ellipse(ribX, y, size * 0.46, size * (0.82 - Math.abs(rib) * 0.16), 0, 0, FULL_TURN);
    paint.fill();
  }
  paint.strokeStyle = STEM;
  paint.lineWidth = size * 0.16;
  paint.lineCap = "round";
  paint.beginPath();
  paint.moveTo(x, y - size * 0.72);
  paint.quadraticCurveTo(x + size * 0.02, y - size * 1, x + size * 0.2, y - size * 1.06);
  paint.stroke();
  if (isGrinning) carveFace(paint, x, y, size);
}

function carveFace(paint: Paint, x: number, y: number, size: number): void {
  const fire = paint.createRadialGradient(x, y + size * 0.2, 0, x, y, size * 0.9);
  fire.addColorStop(0, "#fff3b0");
  fire.addColorStop(1, "#ffab2e");
  paint.fillStyle = fire;
  paint.beginPath();
  for (const lean of [-1, 1]) {
    paint.moveTo(x + lean * size * 0.16, y - size * 0.1);
    paint.lineTo(x + lean * size * 0.52, y - size * 0.08);
    paint.lineTo(x + lean * size * 0.4, y - size * 0.38);
    paint.closePath();
  }
  // A grin with two teeth above and one below.
  paint.moveTo(x - size * 0.6, y + size * 0.14);
  paint.quadraticCurveTo(x - size * 0.4, y + size * 0.24, x - size * 0.26, y + size * 0.24);
  paint.lineTo(x - size * 0.24, y + size * 0.36);
  paint.lineTo(x - size * 0.1, y + size * 0.36);
  paint.lineTo(x - size * 0.08, y + size * 0.27);
  paint.lineTo(x + size * 0.14, y + size * 0.27);
  paint.lineTo(x + size * 0.16, y + size * 0.37);
  paint.lineTo(x + size * 0.3, y + size * 0.35);
  paint.lineTo(x + size * 0.32, y + size * 0.24);
  paint.quadraticCurveTo(x + size * 0.46, y + size * 0.22, x + size * 0.6, y + size * 0.14);
  paint.quadraticCurveTo(x + size * 0.38, y + size * 0.6, x + size * 0.1, y + size * 0.6);
  paint.lineTo(x + size * 0.08, y + size * 0.48);
  paint.lineTo(x - size * 0.1, y + size * 0.48);
  paint.lineTo(x - size * 0.12, y + size * 0.6);
  paint.quadraticCurveTo(x - size * 0.4, y + size * 0.56, x - size * 0.6, y + size * 0.14);
  paint.fill();
}

/** `lift` from -1 to 1 is how high the wings are. */
function paintBat(paint: Paint, x: number, y: number, size: number, lift: number, color: string): void {
  const raised = clamp(lift, -1, 1) * size * 0.6;
  paint.fillStyle = color;
  paint.beginPath();
  for (const lean of [-1, 1]) {
    paint.moveTo(x, y - size * 0.2);
    paint.quadraticCurveTo(x + lean * size * 0.7, y - size * 0.5 - raised, x + lean * size * 1.6, y - raised);
    paint.quadraticCurveTo(x + lean * size * 1.15, y - raised * 0.5, x + lean * size * 1.05, y + size * 0.3 - raised * 0.5);
    paint.quadraticCurveTo(x + lean * size * 0.75, y + size * 0.02 - raised * 0.3, x + lean * size * 0.5, y + size * 0.34);
    paint.quadraticCurveTo(x + lean * size * 0.25, y + size * 0.16, x, y + size * 0.5);
    // An ear on each side of the head.
    paint.moveTo(x, y - size * 0.3);
    paint.lineTo(x + lean * size * 0.24, y - size * 0.6);
    paint.lineTo(x + lean * size * 0.24, y);
  }
  paint.fill();
}

function paintCobweb(paint: Paint, cornerX: number, sign: number, size: number): void {
  const THREADS = 5;
  const at = (thread: number, reach: number): [number, number] => {
    const angle = (thread / (THREADS - 1)) * (FULL_TURN / 4);
    return [cornerX + sign * Math.cos(angle) * size * reach, Math.sin(angle) * size * reach];
  };
  paint.strokeStyle = THREAD;
  paint.lineWidth = 1;
  paint.beginPath();
  for (let thread = 0; thread < THREADS; thread += 1) {
    paint.moveTo(cornerX, 0);
    paint.lineTo(...at(thread, 1));
    if (thread === 0) continue;
    for (const ring of [0.3, 0.52, 0.74, 0.94]) {
      paint.moveTo(...at(thread - 1, ring));
      paint.quadraticCurveTo(...at(thread - 0.5, ring * 0.84), ...at(thread, ring));
    }
  }
  paint.stroke();
}
