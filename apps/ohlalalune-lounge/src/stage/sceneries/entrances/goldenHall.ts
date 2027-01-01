import type { Color } from "@/stage/drawing/color";
import { paintTowers, TOWN_LIGHTS } from "@/stage/sceneries/materials";
import { fillRectangle, fillSky, halo } from "@/stage/sceneries/pieces";
import type { DoorPlace, Entrance } from "@/stage/sceneries/scenery";

import { outlineDoor, paintHandles, paintSteps, SIDES } from "./parts";

const GLOW: Color = [255, 206, 132];
const STONE = ["#e0bd84", "#94683c"] as const;
const DARK_STONE = ["#a87a48", "#6a4526"] as const;
/** The windows beside the door, and the columns between them, from the middle. */
const WINDOWS_AT = 0.78;
const COLUMNS_AT = [0.52, 1.04] as const;

/** An old opera house: a stair with a red carpet, columns, a pediment, and a door twice as tall as a guest. */
export const goldenHallEntrance: Entrance = {
  ground: 0.76,
  sign: { color: "#ffd98f", glow: "#ff9d2e", light: "#fff7e0" },
  doorway: { width: 0.56, height: 1.02, lift: 0.17, isArched: true, opens: "swing" },
  paintStreet({ layout: { width }, paint, random }, { street, unit }) {
    fillSky(paint, width, street, ["#160d1c", "#2e1a2a", "#5a2f2c"]);
    paintTowers(paint, random, width, street, unit * 0.9, "#1a0f18", TOWN_LIGHTS);
  },
  paintGate({ paint }, door) {
    const { ground, street, top, unit, width, x } = door;
    const [half, roof] = [unit * 1.16, top - unit * 0.1];
    fillRectangle(paint, x - half, roof, half * 2, street - roof, ["#c99a5c", "#7e5430"]);
    halo(paint, x, ground - unit * 0.6, unit * 1.5, GLOW, 0.5);
    // The pediment.
    paint.fillStyle = STONE[0];
    paint.beginPath();
    paint.moveTo(x - half * 1.05, roof);
    paint.lineTo(x, roof - unit * 0.24);
    paint.lineTo(x + half * 1.05, roof);
    paint.fill();
    paint.fillStyle = DARK_STONE[1];
    paint.beginPath();
    paint.moveTo(x - half * 0.86, roof - unit * 0.028);
    paint.lineTo(x, roof - unit * 0.2);
    paint.lineTo(x + half * 0.86, roof - unit * 0.028);
    paint.fill();
    paintLyre(paint, x, roof - unit * 0.1, unit * 0.1);
    fillRectangle(paint, x - half * 1.05, roof, half * 2.1, unit * 0.07, STONE);
    for (const side of SIDES) {
      paintWindow(paint, {
        ...door,
        x: x + side * unit * WINDOWS_AT,
        width: unit * 0.3,
        top: top + unit * 0.24,
        ground: ground - unit * 0.1,
      });
      for (const away of COLUMNS_AT) paintColumn(paint, x + side * unit * away, roof + unit * 0.07, ground, unit);
    }
    outlineDoor(paint, door, true, unit * 0.06);
    paint.fillStyle = STONE[0];
    paint.fill();
    outlineDoor(paint, door, true, unit * 0.025);
    paint.fillStyle = DARK_STONE[1];
    paint.fill();
    paintSteps(paint, { ...door, width: half * 2 - unit * 0.1 }, 4, 0.14, ["#d6b07a", "#8a6038"]);
    const carpet = paint.createLinearGradient(0, ground, 0, street);
    carpet.addColorStop(0, "#8a1a26");
    carpet.addColorStop(1, "#c42c3a");
    paint.fillStyle = carpet;
    paint.beginPath();
    paint.moveTo(x - width * 0.42, ground);
    paint.lineTo(x + width * 0.42, ground);
    paint.lineTo(x + width * 0.56, street);
    paint.lineTo(x - width * 0.56, street);
    paint.fill();
  },
  paintDoors(paint, door) {
    const { height, top, unit, width, x } = door;
    fillRectangle(paint, x - width / 2, top, width, height, ["#9a2c2a", "#5e1618"]);
    paint.strokeStyle = "#e3b56c";
    paint.lineWidth = unit * 0.012;
    for (const side of SIDES) {
      for (const [from, tall] of [
        [0.3, 0.3],
        [0.64, 0.3],
      ] as const)
        paint.strokeRect(x + side * width * 0.25 - width * 0.17, top + height * from, width * 0.34, height * tall);
    }
    // Light falls through a fan of glass above the leaves.
    paint.fillStyle = "#ffe0a0";
    paint.beginPath();
    paint.arc(x, top + width / 2, width * 0.42, Math.PI, 0);
    paint.fill();
    paint.beginPath();
    for (let ray = 1; ray < 6; ray += 1) {
      const angle = Math.PI + (ray / 6) * Math.PI;
      paint.moveTo(x, top + width / 2);
      paint.lineTo(x + Math.cos(angle) * width * 0.42, top + width / 2 + Math.sin(angle) * width * 0.42);
    }
    paint.strokeStyle = "#8c2a28";
    paint.stroke();
    paint.fillStyle = "#3a0c0e";
    paint.fillRect(x - 1, top, 2, height);
    paintHandles(paint, door, "#f4d08a");
  },
  drawLife({ brush, door: { ground, unit, x }, drift }) {
    for (const side of SIDES) {
      const [lampX, lampY] = [x + side * unit * 1.24, ground - unit * 0.34];
      const breath = 1 + Math.sin(drift * 1.7 + side) * 0.05;
      fillRectangle(brush.paint, lampX - unit * 0.012, lampY, unit * 0.024, unit * 0.51, ["#4a3424", "#20140e"]);
      brush.addLight(() => brush.glow(lampX, lampY, unit * 0.5 * breath, unit * 0.5 * breath, GLOW, 0.7));
      brush.dot(lampX, lampY, unit * 0.06, "#fff0cc");
    }
  },
};

function paintColumn(paint: CanvasRenderingContext2D, x: number, top: number, ground: number, unit: number): void {
  const half = unit * 0.05;
  const stone = paint.createLinearGradient(x - half, 0, x + half, 0);
  stone.addColorStop(0, "#8a6038");
  stone.addColorStop(0.35, "#f2d6a2");
  stone.addColorStop(1, "#7a5230");
  paint.fillStyle = stone;
  paint.fillRect(x - half, top, half * 2, ground - top);
  paint.fillRect(x - half * 1.5, top, half * 3, unit * 0.045);
  paint.fillRect(x - half * 1.5, ground - unit * 0.045, half * 3, unit * 0.045);
}

function paintWindow(paint: CanvasRenderingContext2D, place: DoorPlace): void {
  outlineDoor(paint, place, true, place.unit * 0.03);
  paint.fillStyle = STONE[0];
  paint.fill();
  outlineDoor(paint, place, true);
  const glass = paint.createLinearGradient(0, place.top, 0, place.ground);
  glass.addColorStop(0, "#ffe6ae");
  glass.addColorStop(1, "#d98a42");
  paint.fillStyle = glass;
  paint.fill();
  paint.fillStyle = DARK_STONE[1];
  paint.fillRect(place.x - 1.5, place.top, 3, place.ground - place.top);
  for (const share of [0.36, 0.68])
    paint.fillRect(place.x - place.width / 2, place.top + (place.ground - place.top) * share, place.width, 2.5);
}

function paintLyre(paint: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  paint.strokeStyle = "#f4d08a";
  paint.lineWidth = size * 0.14;
  paint.beginPath();
  for (const side of SIDES) {
    paint.moveTo(x, y + size * 0.6);
    paint.bezierCurveTo(
      x + side * size,
      y + size * 0.4,
      x + side * size * 0.3,
      y - size * 0.2,
      x + side * size * 0.7,
      y - size * 0.6,
    );
  }
  paint.moveTo(x - size * 0.5, y - size * 0.3);
  paint.lineTo(x + size * 0.5, y - size * 0.3);
  paint.stroke();
}
