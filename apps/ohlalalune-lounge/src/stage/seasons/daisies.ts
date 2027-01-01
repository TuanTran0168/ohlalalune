import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Random } from "@/stage/drawing/random";

import { dot, drawFalling, reachIn, scaleOf } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

const BARK = "#4b372c";
const LEAVES = ["#d9a441", "#c9702c", "#a8442a", "#e6c05a"] as const;
const FALLING_LEAF: Color = [222, 166, 70];
const WARM: Color = [255, 214, 150];
const GREENS = ["#4c6b45", "#5f8254", "#39533a"] as const;
const FRAME = "#3d6a72";
const TYRE = "#1d1917";
const DAISIES_IN_A_HEAP = 130;

export const daisies: SeasonArt = {
  /** The bicycle of a flower seller, and a basket that was already taken off it. */
  paintProp(paint, { ground, height, side, x }, random) {
    if (side === "left") paintBicycle(paint, random, x, ground, height);
    else {
      paintHeap(paint, random, x, ground - height * 0.52, height * 0.27, height * 0.24, height);
      paintBasket(paint, x, ground, height * 0.38, height * 0.21);
    }
    return [];
  },

  /** Leaves that turn, in both corners. */
  paintGarland(paint, layout, random) {
    const scale = scaleOf(layout);
    const bulbs: Bulb[] = [];
    const tips: [number, number][] = [];
    reachIn(paint, layout, random, { color: BARK, scale }, (x, y) => tips.push([x, y]));
    tips.forEach(([x, y], index) => {
      for (let leaf = 0; leaf < 5; leaf += 1) {
        const color = LEAVES[Math.floor(random() * LEAVES.length)] ?? LEAVES[0];
        paintLeaf(
          paint,
          x + (random() - 0.5) * 16 * scale,
          y,
          FULL_TURN * (0.05 + random() * 0.4),
          (13 + random() * 8) * scale,
          color,
        );
      }
      if (index % 6 === 2) bulbs.push({ x, y: y + 20 * scale, radius: 2.6 * scale, color: WARM });
    });
    return bulbs;
  },

  drawAir: (frame) => drawFalling(frame, FALLING_LEAF, { size: 4, flatness: 0.45, speed: 0.024 }),
};

function paintDaisy(paint: Paint, x: number, y: number, size: number, turn: number): void {
  const PETALS = 9;
  paint.strokeStyle = "#fbf6ec";
  paint.lineWidth = size * 0.34;
  paint.lineCap = "round";
  paint.beginPath();
  for (let petal = 0; petal < PETALS; petal += 1) {
    const angle = turn + (petal / PETALS) * FULL_TURN;
    paint.moveTo(x + Math.cos(angle) * size * 0.35, y + Math.sin(angle) * size * 0.3);
    paint.lineTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size * 0.86);
  }
  paint.stroke();
  dot(paint, x, y, size * 0.34, "#eeb422");
}

/** A cloud of daisies, darker below, where there are mostly leaves. */
function paintHeap(paint: Paint, random: Random, x: number, y: number, half: number, rise: number, height: number): void {
  const spread = () => {
    const turn = random() * FULL_TURN;
    const reach = Math.sqrt(random());
    return [x + Math.cos(turn) * reach * half, y + Math.sin(turn) * reach * rise] as const;
  };
  for (let index = 0; index < DAISIES_IN_A_HEAP; index += 1) {
    dot(paint, ...spread(), height * (0.02 + random() * 0.02), GREENS[index % GREENS.length] ?? GREENS[0]);
  }
  for (let index = 0; index < DAISIES_IN_A_HEAP; index += 1) {
    paintDaisy(paint, ...spread(), height * (0.015 + random() * 0.008), random() * FULL_TURN);
  }
}

function paintBicycle(paint: Paint, random: Random, x: number, ground: number, height: number): void {
  const wheel = height * 0.19;
  const axleY = ground - wheel;
  const [back, front] = [x - height * 0.25, x + height * 0.27];
  const pedals = { x: x - height * 0.03, y: axleY + wheel * 0.15 };
  const seat = { x: x - height * 0.09, y: ground - height * 0.5 };
  const head = { x: x + height * 0.19, y: ground - height * 0.53 };
  const line = (color: string, width: number, ...points: { x: number; y: number }[]) => {
    paint.strokeStyle = color;
    paint.lineWidth = Math.max(1, height * width);
    paint.lineJoin = "round";
    paint.lineCap = "round";
    paint.beginPath();
    for (const point of points) paint.lineTo(point.x, point.y);
    paint.stroke();
  };
  for (const wheelX of [back, front]) paintWheel(paint, wheelX, axleY, wheel);
  const [backAxle, frontAxle] = [
    { x: back, y: axleY },
    { x: front, y: axleY },
  ];
  line(
    FRAME,
    0.016,
    backAxle,
    pedals,
    { x: head.x + height * 0.01, y: head.y + height * 0.06 },
    { x: seat.x + height * 0.015, y: seat.y + height * 0.08 },
    backAxle,
  );
  line(FRAME, 0.016, pedals, seat);
  line(FRAME, 0.016, head, frontAxle);
  line(
    "#c9c2b6",
    0.012,
    head,
    { x: head.x - height * 0.015, y: head.y - height * 0.06 },
    { x: head.x - height * 0.09, y: head.y - height * 0.05 },
  );
  line("#3a241a", 0.035, { x: seat.x - height * 0.04, y: seat.y }, { x: seat.x + height * 0.03, y: seat.y });
  dot(paint, pedals.x, pedals.y, height * 0.022, "#8d877d");
  // The flowers hide the rack and most of the back wheel.
  const load = { x: back - height * 0.01, y: ground - height * 0.58 };
  paintHeap(paint, random, load.x, load.y, height * 0.2, height * 0.2, height);
  paintBasket(paint, load.x, ground - height * 0.34, height * 0.17, height * 0.13);
  paintHeap(paint, random, front + height * 0.02, ground - height * 0.58, height * 0.085, height * 0.07, height * 0.8);
  paintBasket(paint, front + height * 0.02, ground - height * 0.44, height * 0.11, height * 0.07);
}

function paintWheel(paint: Paint, x: number, y: number, radius: number): void {
  const SPOKES = 14;
  paint.strokeStyle = "#b9b2a655";
  paint.lineWidth = Math.max(0.6, radius * 0.02);
  paint.beginPath();
  for (let spoke = 0; spoke < SPOKES; spoke += 1) {
    const angle = (spoke / SPOKES) * FULL_TURN;
    paint.moveTo(x, y);
    paint.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  paint.stroke();
  for (const [color, width, reach] of [
    [TYRE, 0.1, 0.95],
    ["#a9a296", 0.04, 0.87],
  ] as const) {
    paint.strokeStyle = color;
    paint.lineWidth = Math.max(1, radius * width);
    paint.beginPath();
    paint.arc(x, y, radius * reach, 0, FULL_TURN);
    paint.stroke();
  }
}

/** Woven bamboo, wider above than below. */
function paintBasket(paint: Paint, x: number, ground: number, height: number, half: number): void {
  const bamboo = paint.createLinearGradient(x - half, 0, x + half, 0);
  bamboo.addColorStop(0, "#7c5a31");
  bamboo.addColorStop(0.4, "#d2a566");
  bamboo.addColorStop(1, "#6d4a28");
  paint.fillStyle = bamboo;
  paint.beginPath();
  paint.moveTo(x - half, ground - height);
  paint.lineTo(x + half, ground - height);
  paint.lineTo(x + half * 0.72, ground);
  paint.lineTo(x - half * 0.72, ground);
  paint.closePath();
  paint.fill();
  paint.save();
  paint.clip();
  paint.strokeStyle = "#4d331c66";
  paint.lineWidth = Math.max(0.8, height * 0.025);
  paint.beginPath();
  const step = Math.max(3, height * 0.13);
  for (let shift = -height - half; shift < half + height; shift += step) {
    paint.moveTo(x + shift, ground);
    paint.lineTo(x + shift + height, ground - height);
    paint.moveTo(x + shift + height, ground);
    paint.lineTo(x + shift, ground - height);
  }
  paint.stroke();
  paint.restore();
  paint.fillStyle = "#e0b878";
  paint.fillRect(x - half * 1.05, ground - height * 1.04, half * 2.1, height * 0.1);
}

function paintLeaf(paint: Paint, x: number, y: number, angle: number, length: number, color: string): void {
  paint.save();
  paint.translate(x, y);
  paint.rotate(angle);
  paint.fillStyle = color;
  paint.beginPath();
  paint.moveTo(0, 0);
  paint.quadraticCurveTo(length * 0.45, -length * 0.42, length, 0);
  paint.quadraticCurveTo(length * 0.45, length * 0.42, 0, 0);
  paint.fill();
  paint.strokeStyle = "#5a2e1a66";
  paint.lineWidth = Math.max(0.5, length * 0.05);
  paint.beginPath();
  paint.moveTo(0, 0);
  paint.lineTo(length * 0.9, 0);
  paint.stroke();
  paint.restore();
}
