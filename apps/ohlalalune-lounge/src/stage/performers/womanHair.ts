import type { Paint } from "@/stage/drawing/brush";
import { css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";

import type { DrawOnFace } from "./face";
import { combedHair, type Curl, curlyHair, hairline, hangingHair } from "./hairParts";
import { fold, inside, soft } from "./modelling";
import { type Cloth, drape, drawBlossom } from "./singerParts";

/** Drawn from the top of the neck, where the head turns. */
export interface WomanHair {
  /** Behind the shoulders and the clothes. */
  drawBehind: DrawOnFace;
  /** Over the forehead, and what lies on the shoulders. */
  drawInFront: DrawOnFace;
  /** Falls over the shoulder and the arm. */
  drawOverShoulder?: DrawOnFace;
}

/** Half as wide and as high as it is, around the crown. */
const HEADDRESS = { y: -0.112, half: 0.094, height: 0.07, windings: 5 } as const;

/** The wound ring of silk that is worn with an ao dai. The hair is drawn over it. */
export function drawHeaddress(paint: Paint, cloth: Cloth): void {
  const { half, height, windings, y } = HEADDRESS;
  paint.fillStyle = drape(paint, cloth);
  paint.beginPath();
  paint.ellipse(0, y, half, height, 0, 0, FULL_TURN);
  paint.fill();
  inside(paint, () => {
    soft(paint, -half * 0.45, y - height * 0.6, half * 0.5, height * 0.4, mix(cloth.bright, WHITE, 0.4), 0.45);
    fold(paint, cloth.shadow, 0.0032, 0.9, () => {
      for (let winding = 1; winding <= windings; winding += 1) {
        const share = 1 - winding * 0.095;
        paint.moveTo(half * share, y);
        paint.ellipse(0, y + winding * 0.0016, half * share, height * share, 0, 0, FULL_TURN);
      }
    });
  });
}

/** Centre and size of every lock of the curls, from one shoulder over the crown to the other. */
const CURLS = [
  [-0.078, 0.022, 0.026],
  [-0.088, -0.018, 0.027],
  [-0.086, -0.06, 0.028],
  [-0.072, -0.1, 0.028],
  [-0.046, -0.132, 0.027],
  [-0.014, -0.147, 0.026],
  [0.02, -0.146, 0.026],
  [0.05, -0.129, 0.027],
  [0.075, -0.097, 0.028],
  [0.088, -0.056, 0.028],
  [0.088, -0.014, 0.027],
  [0.077, 0.025, 0.026],
] as const satisfies readonly Curl[];
const FRINGE_CURLS = [
  [-0.044, -0.098, 0.016],
  [-0.026, -0.113, 0.016],
  [-0.004, -0.12, 0.016],
  [0.019, -0.116, 0.016],
  [0.039, -0.102, 0.016],
] as const;
const BRAID_KNOTS = 9;
const BRAID_KNOT_LENGTH = 0.024;

const straight: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, 0.23, () => {
      paint.moveTo(-0.06, -0.07);
      paint.bezierCurveTo(-0.078, -0.158, 0.078, -0.158, 0.06, -0.07);
      paint.bezierCurveTo(0.07, 0.02, 0.092, 0.11, 0.078, 0.23);
      paint.quadraticCurveTo(0.05, 0.19, 0.035, 0.05);
      paint.lineTo(-0.035, 0.05);
      paint.quadraticCurveTo(-0.045, 0.13, -0.068, 0.17);
      paint.quadraticCurveTo(-0.078, 0.06, -0.06, -0.07);
    });
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    combedHair(paint, head, [-0.014, -0.15], () => {
      paint.moveTo(-0.05, -0.055);
      paint.bezierCurveTo(-0.07, -0.184, 0.07, -0.184, 0.052, -0.05);
      paint.bezierCurveTo(0.046, -0.09, 0.022, -0.116, -0.014, -0.118);
      paint.bezierCurveTo(-0.034, -0.108, -0.046, -0.088, -0.05, -0.055);
    });
  },
};

const swept: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, -0.03, () => {
      paint.ellipse(0, -0.088, 0.056, 0.06, 0, 0, FULL_TURN);
    });
    curlyHair(paint, head, [[0.032, -0.153, 0.027]]);
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    combedHair(paint, head, [-0.02, -0.15], () => {
      paint.moveTo(-0.05, -0.066);
      paint.bezierCurveTo(-0.068, -0.18, 0.068, -0.18, 0.05, -0.066);
      paint.bezierCurveTo(0.044, -0.104, 0.01, -0.106, -0.02, -0.122);
      paint.bezierCurveTo(-0.036, -0.11, -0.046, -0.09, -0.05, -0.066);
    });
    drawBlossom(paint, 0.046, -0.128, 0.014, head.flower);
    drawEarrings(paint);
  },
};

const wavy: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, 0.12, () => {
      paint.moveTo(-0.058, -0.08);
      paint.bezierCurveTo(-0.076, -0.158, 0.076, -0.158, 0.058, -0.08);
      paint.bezierCurveTo(0.092, -0.03, 0.062, 0.02, 0.092, 0.06);
      paint.bezierCurveTo(0.106, 0.1, 0.07, 0.13, 0.05, 0.115);
      paint.lineTo(-0.05, 0.115);
      paint.bezierCurveTo(-0.07, 0.13, -0.106, 0.1, -0.092, 0.06);
      paint.bezierCurveTo(-0.062, 0.02, -0.092, -0.03, -0.058, -0.08);
    });
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    combedHair(paint, head, [0.014, -0.15], () => {
      paint.moveTo(-0.058, -0.034);
      paint.bezierCurveTo(-0.08, -0.19, 0.078, -0.192, 0.058, -0.034);
      paint.bezierCurveTo(0.052, -0.084, 0.034, -0.112, 0.014, -0.122);
      paint.bezierCurveTo(-0.01, -0.106, -0.044, -0.098, -0.058, -0.034);
    });
  },
};

/** Cut at the chin, with a fringe. */
const bob: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, 0.01, () => {
      paint.moveTo(-0.058, -0.08);
      paint.bezierCurveTo(-0.08, -0.166, 0.08, -0.166, 0.058, -0.08);
      paint.bezierCurveTo(0.074, -0.045, 0.08, -0.012, 0.07, 0.01);
      paint.quadraticCurveTo(0.05, 0.02, 0.028, 0.004);
      paint.lineTo(-0.028, 0.004);
      paint.quadraticCurveTo(-0.05, 0.02, -0.07, 0.01);
      paint.bezierCurveTo(-0.08, -0.012, -0.074, -0.045, -0.058, -0.08);
    });
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    combedHair(paint, head, [0, -0.155], () => {
      paint.moveTo(-0.062, -0.012);
      paint.bezierCurveTo(-0.082, -0.2, 0.082, -0.2, 0.062, -0.012);
      paint.bezierCurveTo(0.046, -0.02, 0.046, -0.06, 0.043, -0.096);
      paint.quadraticCurveTo(0, -0.108, -0.043, -0.096);
      paint.bezierCurveTo(-0.046, -0.06, -0.046, -0.02, -0.062, -0.012);
    });
  },
};

/** One braid over the shoulder, tied with the flower of the evening. */
const braid: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, 0.01, () => {
      paint.ellipse(0, -0.084, 0.058, 0.064, 0, 0, FULL_TURN);
      paint.ellipse(-0.04, -0.03, 0.026, 0.04, 0.3, 0, FULL_TURN);
    });
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    combedHair(paint, head, [0.016, -0.15], () => {
      paint.moveTo(-0.054, -0.036);
      paint.bezierCurveTo(-0.072, -0.186, 0.072, -0.186, 0.052, -0.056);
      paint.bezierCurveTo(0.046, -0.094, 0.032, -0.114, 0.016, -0.12);
      paint.bezierCurveTo(-0.014, -0.112, -0.044, -0.096, -0.054, -0.036);
    });
  },
  drawOverShoulder(paint, head) {
    const locks = css(mix(head.hair, head.light, 0.16), 1);
    const edge = css(mix(head.hair, [0, 0, 0], 0.45), 0.8);
    paint.lineWidth = 0.0025;
    for (let knot = 0; knot < BRAID_KNOTS; knot += 1) {
      const thickness = 0.019 - knot * 0.0011;
      const y = -0.026 + knot * BRAID_KNOT_LENGTH;
      const x = -0.05 - Math.sin((knot / BRAID_KNOTS) * Math.PI) * 0.014;
      paint.fillStyle = locks;
      paint.strokeStyle = edge;
      paint.beginPath();
      paint.ellipse(x, y, thickness, BRAID_KNOT_LENGTH * 0.72, knot % 2 ? 0.5 : -0.5, 0, FULL_TURN);
      paint.fill();
      paint.stroke();
    }
    drawBlossom(paint, -0.051, -0.03 + BRAID_KNOTS * BRAID_KNOT_LENGTH, 0.013, head.flower);
  },
};

const curly: WomanHair = {
  drawBehind(paint, head) {
    hangingHair(paint, head, 0.04, () => paint.ellipse(0, -0.062, 0.084, 0.092, 0, 0, FULL_TURN));
    curlyHair(paint, head, CURLS);
  },
  drawInFront(paint, head) {
    hairline(paint, head);
    curlyHair(paint, head, FRINGE_CURLS);
    drawEarrings(paint);
  },
};

function drawEarrings(paint: Paint): void {
  paint.fillStyle = "#fff4d6";
  for (const side of [-1, 1]) {
    paint.beginPath();
    paint.ellipse(side * 0.049, -0.038, 0.0045, 0.011, 0, 0, FULL_TURN);
    paint.fill();
  }
}

export const WOMAN_HAIR = { straight, swept, wavy, bob, braid, curly } satisfies Record<string, WomanHair>;
