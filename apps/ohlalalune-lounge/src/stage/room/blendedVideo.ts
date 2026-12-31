import { createLayer, type Layer } from "@/stage/drawing/brush";

import type { Frame } from "./frame";
import type { Rectangle } from "./layout";

/**
 * Draws a licensed recording with soft edges, so that it seems to happen in the
 * room. Never used for YouTube, whose player must stay as it is.
 */
export class BlendedVideo {
  private layer: Layer | null = null;

  draw({ brush: { paint }, mood }: Frame, video: HTMLVideoElement, screen: Rectangle): void {
    if (!video.videoWidth || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const width = Math.round(screen.width);
    const height = Math.round(screen.height);
    if (this.layer?.canvas.width !== width || this.layer.canvas.height !== height) this.layer = createLayer(width, height, 1);
    const inner = this.layer.paint;
    inner.globalCompositeOperation = "source-over";
    inner.drawImage(video, 0, 0, width, height);
    inner.globalCompositeOperation = "destination-in";
    for (const [endX, endY] of [
      [width, 0],
      [0, height],
    ] as const) {
      const feather = inner.createLinearGradient(0, 0, endX, endY);
      feather.addColorStop(0, "#0000");
      feather.addColorStop(0.1, "#000");
      feather.addColorStop(0.9, "#000");
      feather.addColorStop(1, "#0000");
      inner.fillStyle = feather;
      inner.fillRect(0, 0, width, height);
    }
    paint.globalAlpha = Math.min(1, mood.stage + 0.2);
    paint.drawImage(this.layer.canvas, screen.x, screen.y);
    paint.globalAlpha = 1;
  }
}
