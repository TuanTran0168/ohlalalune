import { type Color, css } from "@/stage/drawing/color";
import { fillRectangle, fillSky, paintLantern } from "@/stage/sceneries/pieces";
import type { Canvas, DoorPlace, Entrance, Street } from "@/stage/sceneries/scenery";

import { outlineDoor, SIDES } from "./parts";

const SILK = ["#ffd49a", "#e8553f", "#8e1e2c"] as const;
const BRASS = "#d9a55c";
const BULB: Color = [255, 208, 138];
const BULBS = 19;
/** One bulb after the other gets brighter, all the way around in this many seconds. */
const LAP_SECONDS = 5;
const CURB = 10;

/** A theatre in an alley: an arch of bulbs, a rope of brass, and a curtain instead of doors. */
export const velvetRoomEntrance: Entrance = {
  ground: 0.7,
  sign: { color: "#ff6f7d", glow: "#ff4f66", light: "#ffe6e2" },
  doorway: { width: 0.72, height: 1, lift: 0.05, isArched: true, opens: "curtain" },
  paintStreet({ layout: { width }, paint, random }, { street, unit, x }) {
    fillSky(paint, width, street, ["#0c211d", "#1d483f"]);
    for (let index = 0; index < 90; index += 1) {
      paint.fillStyle = random() < 0.5 ? "#0a1c1822" : "#3b7a6c14";
      paint.beginPath();
      paint.ellipse(random() * width, random() * street, 20 + random() * 90, 8 + random() * 40, random() * 3, 0, Math.PI * 2);
      paint.fill();
    }
    for (const side of SIDES) {
      paintShutters(paint, x + side * unit * 1.42, street - unit * 0.92, unit * 0.44, unit * 0.54);
      paintLantern(paint, x + side * unit * 0.86, street - unit * 0.92, unit * 0.085, SILK);
    }
    paint.fillStyle = "#0b1f1b";
    paint.fillRect(0, street - CURB, width, CURB);
  },
  paintGate({ paint }, door) {
    const { ground, street, unit, width, x } = door;
    // A surround of dark wood with two lines of brass.
    for (const [margin, color] of [
      [0.13, "#2a0a10"],
      [0.115, BRASS],
      [0.105, "#4a1019"],
      [0.018, BRASS],
    ] as const) {
      outlineDoor(paint, door, true, unit * margin);
      paint.fillStyle = color;
      paint.fill();
    }
    fillRectangle(paint, x - width * 0.6, ground, width * 1.2, street - ground, ["#a3202f", "#5e0f1b"]);
    for (const side of SIDES) paintRope(paint, x + side * width * 0.72, street, unit, side);
  },
  paintDoors: paintCurtain,
  drawLife: drawArchOfBulbs,
};

function paintCurtain(paint: Canvas["paint"], { height, top, width, x }: DoorPlace): void {
  const folds = 12;
  for (let fold = 0; fold < folds; fold += 1) {
    const left = x - width / 2 + (fold * width) / folds;
    const cloth = paint.createLinearGradient(left, 0, left + width / folds, 0);
    for (const [stop, color] of [
      [0, "#4a0f1c"],
      [0.35, "#c23a4d"],
      [0.6, "#8a1e30"],
      [1, "#35090f"],
    ] as const)
      cloth.addColorStop(stop, color);
    paint.fillStyle = cloth;
    paint.fillRect(left, top, width / folds + 1, height);
  }
  paint.fillStyle = BRASS;
  paint.fillRect(x - width / 2, top + height * 0.965, width, height * 0.018);
  for (const side of SIDES) paint.fillRect(x + side * 3 - 1.5, top, 3, height);
}

/** A velvet rope between two posts keeps the queue away from the door. */
function paintRope(paint: Canvas["paint"], x: number, street: number, unit: number, side: number): void {
  const [tall, away] = [unit * 0.34, side * unit * 0.3];
  paint.strokeStyle = "#8a1e30";
  paint.lineWidth = unit * 0.026;
  paint.beginPath();
  paint.moveTo(x, street - tall * 0.9);
  paint.quadraticCurveTo(x + away / 2, street - tall * 0.42, x + away, street - tall * 0.9);
  paint.stroke();
  for (const post of [x, x + away]) {
    fillRectangle(paint, post - unit * 0.011, street - tall, unit * 0.022, tall, ["#f4d08a", "#8a5a2c"]);
    fillRectangle(paint, post - unit * 0.045, street - unit * 0.022, unit * 0.09, unit * 0.022, ["#f4d08a", "#8a5a2c"]);
    paint.fillStyle = "#f4d08a";
    paint.beginPath();
    paint.arc(post, street - tall, unit * 0.024, 0, Math.PI * 2);
    paint.fill();
  }
}

function paintShutters(paint: Canvas["paint"], x: number, y: number, width: number, height: number): void {
  paint.fillStyle = "#081613";
  paint.fillRect(x - width / 2 - 5, y - 5, width + 10, height + 10);
  for (const leaf of [0, 1]) {
    const left = x - width / 2 + (leaf * width) / 2;
    fillRectangle(paint, left + 2, y, width / 2 - 4, height, ["#2c6156", "#245247"]);
    paint.fillStyle = "#12332c";
    for (let slat = 0; slat < 11; slat += 1) paint.fillRect(left + 8, y + 8 + (slat * (height - 14)) / 11, width / 2 - 16, 3);
  }
}

function drawArchOfBulbs({ brush, door, drift }: Street): void {
  const { height, top, unit, width, x } = door;
  const radius = width / 2 + unit * 0.062;
  const straight = height - width / 2;
  const length = straight * 2 + Math.PI * radius;
  for (let index = 0; index < BULBS; index += 1) {
    const along = ((index + 0.5) / BULBS) * length;
    const angle = Math.PI + (along - straight) / radius;
    const isOnArch = along > straight && along < length - straight;
    const bulbX = isOnArch ? x + Math.cos(angle) * radius : x + (along <= straight ? -radius : radius);
    const fromGround = along <= straight ? along : length - along;
    const bulbY = isOnArch ? top + width / 2 + Math.sin(angle) * radius : top + height - fromGround;
    const turn = (((index / BULBS - drift / LAP_SECONDS) % 1) + 1) % 1;
    const shine = 0.55 + 0.45 * turn ** 2;
    brush.addLight(() => brush.glow(bulbX, bulbY, unit * 0.1, unit * 0.1, BULB, 0.6 * shine));
    brush.dot(bulbX, bulbY, unit * 0.017, css([255, 236, 200], shine));
  }
}
