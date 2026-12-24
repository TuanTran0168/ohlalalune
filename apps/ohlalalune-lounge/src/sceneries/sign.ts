import type { Canvas, Entrance } from "./scenery";

const NAME = "Ohlalalune";

/** The neon sign over the entrance, in the colours of the place. */
export function paintSign({ layout: { centerX, height, width }, paint }: Canvas, sign: Entrance["sign"]): void {
  const size = Math.min(width * 0.15, height * 0.12, 96);
  const y = Math.max(size * 1.2, height * 0.17);
  paint.save();
  paint.font = `400 ${size}px Playball, Georgia, serif`;
  paint.textAlign = "center";
  paint.shadowColor = sign.glow;
  paint.shadowBlur = size * 0.8;
  paint.fillStyle = sign.color;
  paint.fillText(NAME, centerX, y);
  paint.fillText(NAME, centerX, y);
  paint.shadowBlur = size * 0.12;
  paint.fillStyle = sign.light;
  paint.fillText(NAME, centerX, y);
  paint.restore();
}
