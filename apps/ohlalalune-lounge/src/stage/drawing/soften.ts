import { createLayer } from "./brush";

/**
 * Makes a finished picture soft, as if the eyes looked at something in front of
 * it: it is made small and large again. Unlike a filter every browser can do
 * this, and a layer that stands still needs it only once.
 */
export function soften(canvas: HTMLCanvasElement, pixels: number): void {
  const paint = canvas.getContext("2d");
  const share = 1 / Math.max(1, pixels);
  if (!paint || share === 1) return;
  const small = createLayer(canvas.width * share, canvas.height * share, 1);
  small.paint.imageSmoothingQuality = "high";
  small.paint.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height);
  paint.save();
  paint.setTransform(1, 0, 0, 1, 0, 0);
  paint.globalCompositeOperation = "copy";
  paint.imageSmoothingQuality = "high";
  paint.drawImage(small.canvas, 0, 0, canvas.width, canvas.height);
  paint.restore();
}
