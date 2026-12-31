import { doorHeight, drawBorder, drawScreenLight, fillRectangle, fillSky, paintDoor, paintLantern } from "./pieces";
import type { Canvas, Scenery } from "./scenery";

const LANTERN_SILK = ["#ffd49a", "#e8553f", "#8e1e2c"] as const;

export const velvetRoom: Scenery = {
  houseLight: [255, 168, 104],
  floor: { back: [26, 10, 14], front: [54, 23, 22], lip: [44, 16, 18] },
  ground: "#12060a",
  backdropGlow: 0.05,
  lineUp: "lounge",
  paintBackdrop: paintCurtain,
  paintForeground: paintValance,
  drawScreenFrame(frame, screen) {
    const { paint } = frame.brush;
    drawScreenLight(frame, screen, frame.mood.light);
    const gold = paint.createLinearGradient(screen.x, screen.y, screen.x + screen.width, screen.y + screen.height);
    for (const [stop, color] of [
      [0, "#8a5a2c"],
      [0.3, "#f0c987"],
      [0.6, "#9a6531"],
      [1, "#e2b26c"],
    ] as const)
      gold.addColorStop(stop, color);
    drawBorder(paint, screen, 12, "#2a0f12");
    drawBorder(paint, screen, 9, gold);
    drawBorder(paint, screen, 3, "#2a0f12");
  },
  entrance: {
    ground: 0.7,
    sign: { color: "#ff6f7d", glow: "#ff4f66", light: "#ffe6e2" },
    paint({ layout: { centerX, height, width }, paint, random }) {
      const ground = height * 0.7;
      fillSky(paint, width, ground, ["#0c211d", "#1d483f"]);
      for (let index = 0; index < 90; index += 1) {
        paint.fillStyle = random() < 0.5 ? "#0a1c1822" : "#3b7a6c14";
        paint.beginPath();
        paint.ellipse(random() * width, random() * ground, 20 + random() * 90, 8 + random() * 40, random() * 3, 0, Math.PI * 2);
        paint.fill();
      }
      const door = doorHeight(width, height);
      const doorWidth = door * 0.62;
      for (const side of [-1, 1])
        paintShutters(paint, centerX + side * doorWidth * 1.95, ground - door * 0.86, doorWidth * 0.72, door * 0.5);
      paintDoor(paint, centerX, ground, door, { frame: "#1a0609", leaf: "#4a1019", light: ["#ffcf94", "#e97f45"] });
      paintAwning(paint, centerX, ground - door * 1.19, doorWidth * 1.42, door * 0.16);
      for (const side of [-1, 1])
        paintLantern(paint, centerX + side * doorWidth * 1.02, ground - door * 0.76, door * 0.085, LANTERN_SILK);
      paint.fillStyle = "#0b1f1b";
      paint.fillRect(0, ground - 10, width, 10);
    },
  },
};

function paintCurtain({ layout: { stageY, width }, paint, random }: Canvas): void {
  let x = -20;
  while (x < width + 20) {
    const fold = 20 + random() * 26;
    const cloth = paint.createLinearGradient(x, 0, x + fold, 0);
    for (const [stop, color] of [
      [0, "#4a0f1c"],
      [0.3, "#a92a3d"],
      [0.52, "#7c1a2b"],
      [1, "#2c0811"],
    ] as const)
      cloth.addColorStop(stop, color);
    paint.fillStyle = cloth;
    paint.fillRect(x, 0, fold + 1, stageY + 4);
    x += fold;
  }
  fillSky(paint, width, stageY + 4, ["#12060acc", "#12060a22", "#12060a99"]);
}

function paintValance({ layout: { height, width }, paint }: Canvas): void {
  const drop = Math.max(34, height * 0.075);
  const count = Math.max(3, Math.round(width / 210));
  const swag = width / count;
  for (let index = 0; index < count; index += 1) {
    const left = index * swag;
    const middle = left + swag / 2;
    const outline = new Path2D(`M${left} 0H${left + swag}V${drop * 0.7}Q${middle} ${drop * 1.9} ${left} ${drop * 0.7}Z`);
    const cloth = paint.createLinearGradient(left, 0, left + swag, 0);
    for (const [stop, color] of [
      [0, "#25070f"],
      [0.5, "#6b1727"],
      [1, "#25070f"],
    ] as const)
      cloth.addColorStop(stop, color);
    paint.fillStyle = cloth;
    paint.fill(outline);
    for (let line = 0; line < 5; line += 1) {
      const isHem = line === 0;
      const y = drop * (0.7 - line * 0.17);
      paint.strokeStyle = isHem ? "#c98a4e" : "#1c050b99";
      paint.lineWidth = 3;
      paint.beginPath();
      paint.moveTo(left, y);
      paint.quadraticCurveTo(middle, drop * (1.9 - line * 0.42), left + swag, y);
      paint.stroke();
    }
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

function paintAwning(paint: Canvas["paint"], x: number, top: number, width: number, drop: number): void {
  const stripes = 9;
  for (let stripe = 0; stripe < stripes; stripe += 1) {
    const upperLeft = x - width * 0.44 + (stripe * width * 0.88) / stripes;
    const lowerLeft = x - width / 2 + (stripe * width) / stripes;
    const lowerRight = lowerLeft + width / stripes;
    paint.fillStyle = stripe % 2 ? "#e6c3ae" : "#7c1a2b";
    paint.beginPath();
    paint.moveTo(upperLeft, top);
    paint.lineTo(upperLeft + (width * 0.88) / stripes, top);
    paint.lineTo(lowerRight, top + drop);
    paint.arc((lowerLeft + lowerRight) / 2, top + drop, (lowerRight - lowerLeft) / 2, 0, Math.PI);
    paint.closePath();
    paint.fill();
  }
}
