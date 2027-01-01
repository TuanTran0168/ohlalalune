import { drawBorder, drawScreenLight, fillSky } from "./pieces";
import { velvetRoomEntrance } from "./entrances/velvetRoom";
import type { Canvas, Scenery } from "./scenery";

export const velvetRoom: Scenery = {
  houseLight: [255, 168, 104],
  air: [150, 60, 150],
  floor: { back: [26, 10, 14], front: [54, 23, 22], lip: [44, 16, 18] },
  ground: "#12060a",
  backdropGlow: 0.05,
  lineUp: "full",
  seating: { chair: "armchair", color: [150, 34, 46], hasTables: true },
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
  entrance: velvetRoomEntrance,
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
