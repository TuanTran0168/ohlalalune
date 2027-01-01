import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, parseColor, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import type { Frame } from "@/stage/room/frame";

import { doorHeight, drawBorder, drawScreenLight, fillRectangle, fillSky, halo, paintDoor } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const VIOLET: Color = [126, 78, 232];
const BLUE: Color = [58, 118, 246];
const WALL = { top: 0.14, bottom: 0.84, share: 0.86 };
const BARS = 34;
/** The wall is made of panels, and the seams stay visible. */
const PANELS = 8;

/** A club with a wall of light, a truss full of lamps and a mirror of a floor. */
export const neonClub: Scenery = {
  houseLight: [190, 160, 255],
  floor: { back: [22, 18, 44], front: [48, 36, 84], lip: [34, 28, 62] },
  ground: "#0a0816",
  backdropGlow: 0.3,
  lineUp: "modern",
  paintBackdrop: paintClub,
  paintForeground: paintTruss,
  drawProps: drawWallOfLight,
  drawScreenFrame(frame, screen) {
    drawScreenLight(frame, screen, [150, 140, 255]);
    drawBorder(frame.brush.paint, screen, 9, "#14122a");
    drawBorder(frame.brush.paint, screen, 3, css(mix(parseColor(frame.scene.accentColor), WHITE, 0.2)));
  },
  entrance: {
    ground: 0.74,
    sign: { color: "#d9c4ff", glow: "#7a4dff", light: "#ffffff" },
    paint({ layout: { centerX, height, width }, paint }) {
      const ground = height * 0.74;
      fillSky(paint, width, ground, ["#0c0a1c", "#191434", "#120f26"]);
      const door = doorHeight(width, height);
      // Tubes of light in the shape of the door, one inside the other.
      for (let frame = 3; frame >= 1; frame -= 1) {
        const [half, tall] = [door * (0.36 + frame * 0.17), door * (1.02 + frame * 0.13)];
        const color = frame % 2 ? VIOLET : BLUE;
        halo(paint, centerX, ground - tall, half * 1.3, color, 0.25);
        for (const [thickness, alpha] of [
          [16, 0.16],
          [4, 0.95],
        ] as const) {
          paint.strokeStyle = css(mix(color, WHITE, thickness < 10 ? 0.45 : 0), alpha);
          paint.lineWidth = thickness;
          paint.beginPath();
          paint.moveTo(centerX - half, ground);
          paint.lineTo(centerX - half, ground - tall);
          paint.lineTo(centerX + half, ground - tall);
          paint.lineTo(centerX + half, ground);
          paint.stroke();
        }
      }
      paintDoor(paint, centerX, ground, door, { frame: "#0d0b1c", leaf: "#241d44", light: ["#cbb6ff", "#5a4bd8"] });
    },
  },
};

const wallOf = ({ centerX, halfStage, stageY }: Frame["layout"]) => ({
  x: centerX - halfStage * WALL.share,
  y: stageY * WALL.top,
  width: halfStage * WALL.share * 2,
  height: stageY * (WALL.bottom - WALL.top),
});

function paintClub({ layout, paint }: Canvas): void {
  const { centerX, halfStage, stageY, width } = layout;
  fillSky(paint, width, stageY + 4, ["#0b0918", "#17122e", "#0f0c20"]);
  // Quilted panels on both sides of the wall of light.
  paint.strokeStyle = "#2b2350";
  paint.lineWidth = 1.5;
  paint.beginPath();
  for (let x = -stageY; x < width; x += 44) {
    paint.moveTo(x, 0);
    paint.lineTo(x + stageY, stageY);
    paint.moveTo(x + stageY, 0);
    paint.lineTo(x, stageY);
  }
  paint.stroke();
  const wall = wallOf(layout);
  fillRectangle(paint, wall.x - 10, wall.y - 10, wall.width + 20, wall.height + 20, ["#07060f", "#0b0918"]);
  for (const side of [-1, 1]) paintSpeakers(paint, centerX + side * halfStage * 0.99, stageY, stageY * 0.44);
}

function paintSpeakers(paint: Paint, x: number, base: number, height: number): void {
  const width = height * 0.36;
  const boxes = 3;
  for (let box = 0; box < boxes; box += 1) {
    const top = base - height + (box * height) / boxes;
    fillRectangle(paint, x - width / 2, top, width, height / boxes - 3, ["#1c1930", "#100e1e"]);
    for (const [share, radius] of [
      [0.36, 0.26],
      [0.76, 0.12],
    ] as const) {
      const [middle, size] = [top + (height / boxes) * share, width * radius];
      paint.fillStyle = "#07060d";
      paint.beginPath();
      paint.arc(x, middle, size, 0, FULL_TURN);
      paint.fill();
      paint.strokeStyle = "#3a3460";
      paint.lineWidth = 2;
      paint.stroke();
    }
  }
}

/** Bars of light rise and fall like a slow wave, and jump a little with the beat. */
function drawWallOfLight({ brush, drift, isMotionReduced, layout, mood, places, scene }: Frame): void {
  const { paint } = brush;
  const wall = wallOf(layout);
  const level = 0.22 + mood.house * 0.35 + mood.stage * 0.6;
  const accent = parseColor(scene.accentColor);
  const back = paint.createLinearGradient(wall.x, wall.y, wall.x + wall.width, wall.y + wall.height);
  back.addColorStop(0, css(mix([14, 10, 40], VIOLET, 0.42 * level)));
  back.addColorStop(0.5, css(mix([10, 10, 44], BLUE, 0.4 * level)));
  back.addColorStop(1, css(mix([14, 10, 40], accent, 0.36 * level)));
  paint.fillStyle = back;
  paint.fillRect(wall.x, wall.y, wall.width, wall.height);
  if (!places.screen || places.band) {
    const jump = isMotionReduced ? 0 : (1 - (((mood.beat % 1) + 1) % 1)) ** 2 * 0.1 * mood.groove;
    const bar = wall.width / BARS;
    for (let index = 0; index < BARS; index += 1) {
      const share = index / (BARS - 1);
      const wave = 0.5 + 0.28 * Math.sin(drift * 0.5 + share * 7) + 0.14 * Math.sin(drift * 0.83 - share * 15);
      const height = wall.height * Math.min(0.94, wave * 0.72 + jump);
      paint.fillStyle = css(mix(mix(VIOLET, BLUE, share), mix(accent, WHITE, 0.25), wave), 0.55 * level);
      paint.fillRect(wall.x + index * bar + 2, wall.y + wall.height - height, bar - 4, height);
      paint.fillStyle = css(WHITE, 0.55 * level);
      paint.fillRect(wall.x + index * bar + 2, wall.y + wall.height - height - 5, bar - 4, 2);
    }
  }
  paint.fillStyle = "#07060f66";
  for (let panel = 1; panel < PANELS; panel += 1)
    paint.fillRect(wall.x + (panel / PANELS) * wall.width, wall.y, 1.5, wall.height);
  paint.fillRect(wall.x, wall.y + wall.height / 2, wall.width, 1.5);
  brush.addLight(() => {
    brush.glow(
      layout.centerX,
      layout.stageY * 0.5,
      layout.halfStage * 1.3,
      layout.stageY * 0.6,
      mix(VIOLET, BLUE, 0.4),
      0.3 * level,
    );
  });
}

function paintTruss({ layout: { stageY, width }, paint }: Canvas): void {
  const [top, bottom] = [6, Math.max(26, stageY * 0.075)];
  paint.strokeStyle = "#4a4470";
  paint.lineWidth = 4;
  paint.beginPath();
  for (const y of [top, bottom]) {
    paint.moveTo(0, y);
    paint.lineTo(width, y);
  }
  paint.stroke();
  paint.lineWidth = 2;
  paint.beginPath();
  const step = bottom - top;
  for (let x = 0, isDown = true; x < width; x += step, isDown = !isDown) {
    paint.moveTo(x, isDown ? top : bottom);
    paint.lineTo(x + step, isDown ? bottom : top);
  }
  paint.stroke();
}
