import type { Paint } from "@/stage/drawing/brush";
import type { Color } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { halo } from "@/stage/sceneries/pieces";

import { scaleOf, traceStar } from "./pieces";
import type { Bulb, SeasonArt } from "./season";

interface Film {
  tip: string;
  middle: string;
  light: Color;
}

/** The coloured film that children's lanterns are made of. */
const FILMS: readonly Film[] = [
  { tip: "#c81f2e", middle: "#ffb65c", light: [255, 120, 80] },
  { tip: "#d9851c", middle: "#ffe9a0", light: [255, 200, 110] },
  { tip: "#2f8a5a", middle: "#d8f0a0", light: [150, 230, 140] },
];
const RED: Film = { tip: "#c81f2e", middle: "#ffb65c", light: [255, 120, 80] };
const FRAME = "#e8c98a";
const STICK = "#6b4426";
const LANTERN_DISTANCE = 120;
/** Nothing hangs over the middle, where the screen is. */
const FREE_MIDDLE = 0.34;

export const midAutumn: SeasonArt = {
  /** The two lanterns that every child carries: a star and a carp. */
  paintProp(paint, { ground, height, side, x }) {
    const top = ground - height;
    paint.strokeStyle = STICK;
    paint.lineWidth = Math.max(2, height * 0.022);
    paint.lineCap = "round";
    paint.beginPath();
    paint.moveTo(x, ground);
    paint.lineTo(x, top + height * 0.2);
    paint.moveTo(x - height * 0.14, ground);
    paint.lineTo(x + height * 0.14, ground);
    paint.stroke();
    const size = height * 0.27;
    const y = top + height * 0.3;
    if (side === "left") paintStarLantern(paint, x, y, size, RED);
    else paintCarp(paint, x, y, size);
    return [{ x, y, radius: size * 0.42, color: side === "left" ? RED.light : [255, 170, 90] }];
  },

  paintGarland(paint, layout, random) {
    const { headerHeight, height, width } = layout;
    const scale = scaleOf(layout);
    const bulbs: Bulb[] = [];
    const count = Math.max(4, Math.round(width / (LANTERN_DISTANCE * scale)));
    for (let index = 0; index < count; index += 1) {
      const share = (index + 0.5) / count;
      if (Math.abs(share - 0.5) < FREE_MIDDLE / 2) continue;
      const film = FILMS[index % FILMS.length] ?? RED;
      const size = (15 + random() * 6) * scale;
      const x = share * width;
      const y = headerHeight * scale + height * 0.06 * random() + size * 0.4;
      paint.fillStyle = "#1c100c";
      paint.fillRect(x - 0.75, 0, 1.5, y - size);
      paintStarLantern(paint, x, y, size, film);
      bulbs.push({ x, y, radius: size * 0.42, color: film.light });
    }
    return bulbs;
  },
};

function paintStarLantern(paint: Paint, x: number, y: number, size: number, { light, middle, tip }: Film): void {
  halo(paint, x, y, size * 2.6, light, 0.4);
  const film = paint.createRadialGradient(x, y, 0, x, y, size);
  film.addColorStop(0, middle);
  film.addColorStop(1, tip);
  paint.fillStyle = film;
  traceStar(paint, x, y, size);
  paint.fill();
  paint.strokeStyle = FRAME;
  paint.lineWidth = Math.max(1, size * 0.045);
  paint.stroke();
  paint.beginPath();
  paint.arc(x, y, size, 0, FULL_TURN);
  paint.stroke();
  // Tassels on both lower tips.
  for (const lean of [-1, 1]) {
    const tasselX = x + lean * size * 0.59;
    paint.fillStyle = tip;
    paint.fillRect(tasselX - size * 0.05, y + size * 0.8, size * 0.1, size * 0.5);
  }
}

function paintCarp(paint: Paint, x: number, y: number, size: number): void {
  halo(paint, x, y, size * 2.6, [255, 160, 90], 0.4);
  const film = paint.createRadialGradient(x, y, 0, x, y, size * 1.2);
  film.addColorStop(0, "#ffd98a");
  film.addColorStop(1, "#d8431f");
  paint.fillStyle = film;
  paint.strokeStyle = FRAME;
  paint.lineWidth = Math.max(1, size * 0.045);
  // The tail, the fin, then the body over both.
  paint.beginPath();
  paint.moveTo(x + size * 0.7, y);
  paint.quadraticCurveTo(x + size * 1.15, y - size * 0.6, x + size * 1.45, y - size * 0.62);
  paint.quadraticCurveTo(x + size * 1.2, y, x + size * 1.45, y + size * 0.62);
  paint.quadraticCurveTo(x + size * 1.15, y + size * 0.6, x + size * 0.7, y);
  paint.moveTo(x - size * 0.3, y - size * 0.45);
  paint.quadraticCurveTo(x + size * 0.1, y - size * 1.05, x + size * 0.5, y - size * 0.4);
  paint.closePath();
  paint.fill();
  paint.stroke();
  paint.beginPath();
  paint.ellipse(x, y, size, size * 0.56, 0, 0, FULL_TURN);
  paint.fill();
  paint.stroke();
  paint.beginPath();
  for (let row = 0; row < 4; row += 1) {
    const scaleX = x - size * 0.2 + row * size * 0.28;
    for (const lift of [-0.2, 0.08, 0.36]) {
      paint.moveTo(scaleX, y + size * (lift - 0.14));
      paint.arc(scaleX, y + size * lift, size * 0.14, -FULL_TURN / 4, FULL_TURN / 4);
    }
  }
  paint.stroke();
  paint.fillStyle = "#fff6e0";
  paint.beginPath();
  paint.arc(x - size * 0.62, y - size * 0.1, size * 0.12, 0, FULL_TURN);
  paint.fill();
  paint.fillStyle = "#1c100c";
  paint.beginPath();
  paint.arc(x - size * 0.64, y - size * 0.1, size * 0.06, 0, FULL_TURN);
  paint.fill();
}
