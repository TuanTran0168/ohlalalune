import type { Scene } from "@ohlalalune/contracts";

import { type Color, css } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { createRandom, type Random } from "@/stage/drawing/random";

import { type Frame, toSeconds } from "./frame";

interface Flower {
  fromX: number;
  toX: number;
  height: number;
  turn: number;
  startsAt: number;
}

const COLORS: Record<Scene["flowerKey"], Color> = {
  white_lotus: [255, 236, 240],
  red_rose: [214, 40, 62],
  yellow_daisy: [250, 206, 84],
  lavender: [184, 152, 230],
};
const FLIGHT_SECONDS = 1.5;
const LYING_SECONDS = 7;
/** A burst of thousands is drawn as this many. */
const MOST_FLOWERS = 60;
const PETALS = 5;

/** Room for this many flowers in one second, so that seconds never share one. */
const SEEDS_PER_SECOND = 1_000;

/** Flowers fly from the tables and stay on the stage for a moment. */
export class Flowers {
  private flowers: Flower[] = [];
  private second = 0;
  private receivedThisSecond = 0;
  private thrownByGuest = 0;

  /**
   * Flowers from the room. Where they fly depends only on the second they were
   * thrown in, so everybody sees the same ones.
   */
  receive(count: number, thrownAt: number): void {
    const second = Math.floor(thrownAt / 1000);
    if (second !== this.second) [this.second, this.receivedThisSecond] = [second, 0];
    const visible = Math.min(MOST_FLOWERS, Math.ceil(Math.sqrt(count) * 2));
    for (let index = 0; index < visible; index += 1) {
      this.add(createRandom(second * SEEDS_PER_SECOND + this.receivedThisSecond), toSeconds(thrownAt));
      this.receivedThisSecond += 1;
    }
  }

  /** The flower of this guest flies at once and only for them. */
  tossOwn(seconds: number): void {
    this.thrownByGuest += 1;
    this.add(createRandom(this.thrownByGuest), seconds);
  }

  private add(random: Random, seconds: number): void {
    this.flowers.push({
      fromX: random() * 2 - 1,
      toX: random() * 1.6 - 0.8,
      height: 0.5 + random() * 0.4,
      turn: random() * FULL_TURN,
      startsAt: seconds + random() * 0.8,
    });
    this.flowers = this.flowers.slice(-MOST_FLOWERS * 2);
  }

  draw({ brush: { paint }, layout, scene, seconds }: Frame): void {
    this.flowers = this.flowers.filter((flower) => {
      const age = seconds - flower.startsAt;
      // Time starts again every hour, which would freeze old flowers.
      return age < FLIGHT_SECONDS + LYING_SECONDS && age > -FLIGHT_SECONDS;
    });
    const color = COLORS[scene.flowerKey];
    const { centerX, halfStage, lipY, stageY, usable } = layout;
    for (const flower of this.flowers) {
      const age = seconds - flower.startsAt;
      if (age < 0) continue;
      const flight = Math.min(1, age / FLIGHT_SECONDS);
      const landing = stageY + (lipY - stageY) * 0.5;
      const x = centerX + (flower.fromX + (flower.toX - flower.fromX) * flight) * halfStage;
      const y = usable * (1 - flight) + landing * flight - Math.sin(flight * Math.PI) * flower.height * usable * 0.35;
      const size = 9 - flight * 4;
      paint.save();
      paint.globalAlpha = Math.min(1, (FLIGHT_SECONDS + LYING_SECONDS - age) / 2);
      paint.translate(x, y);
      paint.rotate(flower.turn + flight * 5);
      paint.strokeStyle = "#3f6b3a";
      paint.lineWidth = 1.6;
      paint.beginPath();
      paint.moveTo(0, 0);
      paint.lineTo(0, size * 2.4);
      paint.stroke();
      paint.fillStyle = css(color);
      for (let petal = 0; petal < PETALS; petal += 1) {
        paint.rotate(FULL_TURN / PETALS);
        paint.beginPath();
        paint.ellipse(0, -size * 0.45, size * 0.32, size * 0.5, 0, 0, FULL_TURN);
        paint.fill();
      }
      paint.restore();
    }
  }
}
