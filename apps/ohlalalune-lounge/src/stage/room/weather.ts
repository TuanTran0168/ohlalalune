import type { Scene } from "@ohlalalune/contracts";

import { type Color, css } from "@/stage/drawing/color";
import { createRandom } from "@/stage/drawing/random";

import type { Frame } from "./frame";

interface Particle {
  x: number;
  y: number;
  speed: number;
  size: number;
}

type WeatherKind = Scene["weather"]["kind"];

const random = createRandom(31);
const PARTICLES: readonly Particle[] = Array.from({ length: 220 }, () => ({
  x: random(),
  y: random(),
  speed: 0.6 + random() * 0.8,
  size: random(),
}));

const FIREFLY: Color = [214, 255, 140];
const MIST: Color = [190, 205, 220];
const SMOKE: Color = [170, 160, 190];

/** Weather stays behind the audience and never covers the player. */
const DRAW: Record<WeatherKind, (frame: Frame, intensity: number) => void> = {
  clear: () => {},
  mist: (frame, intensity) => drawClouds(frame, intensity, MIST, 0.72),
  smoke: (frame, intensity) => drawClouds(frame, intensity, SMOKE, 0.5),
  rain: drawRain,
  fireflies: drawFireflies,
  petals: drawPetals,
};

export function drawWeather(frame: Frame): void {
  const { intensity, kind } = frame.scene.weather;
  DRAW[kind](frame, intensity);
}

const particles = (share: number) => PARTICLES.slice(0, Math.round(PARTICLES.length * share));

function drawClouds({ brush, drift, layout }: Frame, intensity: number, color: Color, height: number): void {
  brush.addLight(() => {
    for (let index = 0; index < 9; index += 1) {
      const x = (((index * 0.29 + drift * 0.004 * (1 + (index % 3))) % 1.5) - 0.25) * layout.width;
      const y = layout.stageY * (height + (index % 3) * 0.13) + Math.sin(drift * 0.12 + index) * 10;
      brush.glow(x, y, layout.width * 0.3 + 80, layout.usable * 0.1, color, 0.2 * intensity);
    }
  });
}

function drawRain({ brush, isMotionReduced, layout, seconds }: Frame, intensity: number): void {
  if (isMotionReduced) return;
  const { paint } = brush;
  paint.strokeStyle = css([190, 215, 235], 0.28);
  paint.lineWidth = 1.1;
  paint.beginPath();
  for (const drop of particles(0.3 + intensity * 0.7)) {
    const y = (((drop.y + seconds * drop.speed * 1.3) % 1.1) - 0.05) * layout.lipY;
    const x = drop.x * layout.width;
    const length = 10 + drop.size * 16;
    paint.moveTo(x, y);
    paint.lineTo(x - length * 0.12, y + length);
  }
  paint.stroke();
}

function drawFireflies({ brush, drift, layout }: Frame, intensity: number): void {
  brush.addLight(() => {
    for (const fly of particles(0.2 * intensity)) {
      const x = (fly.x + Math.sin(drift * 0.2 * fly.speed + fly.y * 20) * 0.03) * layout.width;
      const y = (0.3 + fly.y * 0.65 + Math.sin(drift * 0.3 + fly.x * 20) * 0.02) * layout.lipY;
      const shine = Math.max(0, Math.sin(drift * fly.speed + fly.x * 40));
      brush.glow(x, y, 4 + fly.size * 5, 4 + fly.size * 5, FIREFLY, 0.8 * shine);
    }
  });
}

function drawPetals({ brush, drift, layout }: Frame, intensity: number): void {
  const { paint } = brush;
  paint.fillStyle = css([255, 196, 92], 0.75);
  for (const petal of particles(0.25 * intensity)) {
    const y = ((petal.y + drift * 0.025 * petal.speed) % 1) * layout.lipY;
    const x = (petal.x + Math.sin(drift * 0.5 + petal.y * 30) * 0.03) * layout.width;
    paint.beginPath();
    paint.ellipse(x, y, 2 + petal.size * 3, 1.5 + petal.size * 1.4, drift * petal.speed + petal.x * 9, 0, Math.PI * 2);
    paint.fill();
  }
}
