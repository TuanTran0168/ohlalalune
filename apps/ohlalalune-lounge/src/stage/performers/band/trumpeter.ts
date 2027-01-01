import { css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { soft } from "@/stage/performers/modelling";

import { boomMicrophone, oval, rod } from "./gear";
import { underLamps } from "./light";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { TRUMPETER } from "./people";
import type { Body, Playing } from "./playing";
import { liftAt } from "./strokes";

const BODY: Body = { hips: [0.01, -0.4], shoulders: [0.015, -0.74], half: 0.102, facing: -1 };
const VALVES = [-0.1, -0.12, -0.14] as const;
/** How far a trumpet points down from the lips. */
const POINTS_DOWN = -0.1;

/** A trumpet, played to the side so that its bell is seen. */
export function drawTrumpeter(playing: Playing): void {
  const { colors, nod, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  paint.save();
  paint.translate(0, -0.4);
  paint.rotate(0.04 + nod * 3);
  paint.translate(0, 0.4);
  drawPerson(playing, BODY, TRUMPETER);
  drawArm(playing, BODY, TRUMPETER, 1, [-0.07, -0.752]);
  drawTrumpet(playing);
  drawArm(playing, BODY, TRUMPETER, -1, [-0.133, -0.738], { seen: 0.9 });
  paint.restore();
  boomMicrophone(paint, colors, -0.42, [-0.345, -0.755]);
}

function drawTrumpet({ beat, colors, groove, nod, paint }: Playing): void {
  const gold = underLamps(colors, [244, 192, 92], 0.18);
  const [dark, glint] = [underLamps(colors, [142, 90, 32], 0.12), mix(gold, WHITE, 0.6 * colors.brightness)];
  paint.save();
  // It never leaves the lips.
  paint.translate(-0.022 + nod * 0.4, -0.795 + nod * 0.35);
  paint.rotate(POINTS_DOWN);
  const tube = paint.createLinearGradient(0, -0.014, 0, 0.046);
  for (const [stop, color] of [
    [0, glint],
    [0.3, gold],
    [0.6, dark],
    [0.8, glint],
    [1, gold],
  ] as const)
    tube.addColorStop(stop, css(color));
  const metal = css(gold);
  // The lead pipe, and the long loop under it.
  paint.strokeStyle = metal;
  paint.lineWidth = 0.0095;
  paint.lineCap = "round";
  paint.beginPath();
  paint.roundRect(-0.215, 0, 0.165, 0.038, 0.019);
  paint.stroke();
  rod(
    paint,
    [
      [-0.016, 0],
      [-0.2, 0],
    ],
    0.0085,
    metal,
  );
  rod(
    paint,
    [
      [0, 0],
      [-0.012, 0],
    ],
    0.0135,
    colors.chrome,
  );
  paint.fillStyle = tube;
  paint.beginPath();
  paint.moveTo(-0.06, -0.006);
  paint.lineTo(-0.2, -0.008);
  paint.bezierCurveTo(-0.255, -0.01, -0.285, -0.018, -0.304, -0.054);
  paint.lineTo(-0.304, 0.056);
  paint.bezierCurveTo(-0.285, 0.02, -0.255, 0.008, -0.2, 0.006);
  paint.lineTo(-0.06, 0.005);
  paint.closePath();
  paint.fill();
  oval(paint, -0.305, 0.001, 0.0125, 0.056, css(glint));
  oval(paint, -0.307, 0.001, 0.0085, 0.046, css(underLamps(colors, [92, 52, 18], 0.06)));
  soft(paint, -0.262, -0.006, 0.03, 0.008, glint, 0.8);
  for (const [index, x] of VALVES.entries()) {
    // One finger after the other.
    const pressed = (1 - liftAt(beat, 1.5, index * 0.5)) * 0.009 * groove;
    rod(
      paint,
      [
        [x, -0.034 + pressed],
        [x, -0.02],
      ],
      0.004,
      colors.chrome,
    );
    oval(paint, x, -0.036 + pressed, 0.0075, 0.0035, colors.ivory);
    paint.fillStyle = tube;
    paint.beginPath();
    paint.roundRect(x - 0.008, -0.022, 0.016, 0.068, 0.004);
    paint.fill();
    paint.fillStyle = css(dark, 0.5);
    paint.beginPath();
    paint.arc(x, 0.049, 0.0055, 0, FULL_TURN);
    paint.fill();
  }
  paint.restore();
}
