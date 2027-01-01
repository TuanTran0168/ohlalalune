/** Walls, roofs and streets that are seen both from the street and from inside. */
import type { Paint } from "@/stage/drawing/brush";
import { type Color, css } from "@/stage/drawing/color";
import type { Random } from "@/stage/drawing/random";

import { fillRectangle } from "./pieces";

export function paintBricks(paint: Paint, random: Random, width: number, height: number): void {
  paint.fillStyle = "#1a1016";
  paint.fillRect(0, 0, width, height);
  const brickWidth = 34;
  const brickHeight = 13;
  for (let row = 0; row * brickHeight < height; row += 1) {
    for (let x = (row % 2) * -brickWidth * 0.5; x < width; x += brickWidth) {
      const shade = random();
      paint.fillStyle = css([92 + shade * 46, 44 + shade * 22, 40 + shade * 20]);
      paint.fillRect(x + 1, row * brickHeight + 1, brickWidth - 2, brickHeight - 2);
    }
  }
}

export function paintWall(paint: Paint, random: Random, width: number, height: number): void {
  paint.save();
  paint.beginPath();
  paint.rect(0, 0, width, height);
  paint.clip();
  fillRectangle(paint, 0, 0, width, height, ["#d99a3a", "#a86a24"]);
  for (let index = 0; index < 120; index += 1) {
    paint.fillStyle = random() < 0.5 ? "#7a481a1c" : "#ffdc9018";
    paint.beginPath();
    paint.ellipse(random() * width, random() * height, 14 + random() * 80, 8 + random() * 40, random() * 3, 0, Math.PI * 2);
    paint.fill();
  }
  paint.restore();
}

export function paintTiles(paint: Paint, width: number, drop: number): void {
  const tile = 22;
  for (let row = 0; row < 2; row += 1) {
    for (let x = (row * -tile) / 2; x < width + tile; x += tile) {
      paint.fillStyle = row ? "#7c3a24" : "#5c2a1c";
      paint.beginPath();
      paint.arc(x + tile / 2, (drop * (row + 1)) / 2 - tile / 4, tile / 2, 0, Math.PI);
      paint.rect(x, (drop * row) / 2 - tile, tile, drop / 2 + tile * 0.75);
      paint.fill();
    }
  }
}

export function paintShutter(paint: Paint, x: number, y: number, width: number, height: number): void {
  paint.fillStyle = "#1d2a22";
  paint.fillRect(x - width / 2 - 4, y - 4, width + 8, height + 8);
  fillRectangle(paint, x - width / 2, y, width, height, ["#4d7a5e", "#355745"]);
  paint.fillStyle = "#23392e";
  const slats = Math.max(5, Math.round(height / 13));
  for (let slat = 0; slat < slats; slat += 1)
    paint.fillRect(x - width / 2 + 4, y + 5 + (slat * (height - 8)) / slats, width - 8, 3);
  paint.fillRect(x - 1, y, 2, height);
}

/** The windows of a town that stays up late. */
export const TOWN_LIGHTS: readonly Color[] = [
  [255, 208, 138],
  [255, 184, 112],
  [169, 212, 255],
  [255, 236, 206],
];

export function paintTowers(
  paint: Paint,
  random: Random,
  width: number,
  base: number,
  tall: number,
  color: string,
  lights: readonly Color[],
): void {
  for (let x = -20; x < width;) {
    const towerWidth = 36 + random() * 66;
    const height = tall * (0.32 + random() * 0.68);
    paint.fillStyle = color;
    paint.fillRect(x, base - height, towerWidth, height);
    if (random() < 0.3) paint.fillRect(x + towerWidth / 2 - 1, base - height - 18, 2, 18);
    for (let y = base - height + 10; y < base - 7; y += 12) {
      for (let column = x + 7; column < x + towerWidth - 8; column += 10) {
        const light = lights[Math.floor(random() * lights.length)];
        if (random() > 0.22 || !light) continue;
        paint.fillStyle = css(light, 0.25 + random() * 0.48);
        paint.fillRect(column, y, 4, 6);
      }
    }
    x += towerWidth + random() * 10;
  }
}
