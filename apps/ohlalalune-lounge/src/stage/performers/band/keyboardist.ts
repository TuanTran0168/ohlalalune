import { rod } from "./gear";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { KEYBOARDIST } from "./people";
import type { Body, Playing } from "./playing";
import { liftAt } from "./strokes";

/** Which hand, how often it plays, and where in the beat it starts. */
const HANDS = [
  [-1, 1, 0],
  [1, 0.5, 0.25],
] as const;
const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.735], half: 0.096, facing: 0 };

/** A stage piano on crossed legs, played standing. It goes where no grand piano can. */
export function drawKeyboardist(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  drawPerson(playing, BODY, KEYBOARDIST);
  for (const [side, every, from] of HANDS) {
    drawArm(playing, BODY, KEYBOARDIST, side, [side * 0.098, -0.49 - liftAt(beat, every, from) * 0.03 * groove], { seen: 0.74 });
  }

  rod(
    paint,
    [
      [-0.17, -0.02],
      [0.17, -0.4],
    ],
    0.018,
    colors.black,
  );
  rod(
    paint,
    [
      [0.17, -0.02],
      [-0.17, -0.4],
    ],
    0.018,
    colors.black,
  );
  // The audience sees its back.
  paint.fillStyle = colors.black;
  paint.strokeStyle = colors.edge;
  paint.lineWidth = 0.007;
  paint.beginPath();
  paint.roundRect(-0.3, -0.455, 0.6, 0.07, 0.014);
  paint.fill();
  paint.stroke();
  paint.fillStyle = colors.ivory;
  paint.fillRect(-0.28, -0.462, 0.56, 0.009);
  paint.fillStyle = colors.wood;
  paint.fillRect(-0.3, -0.455, 0.024, 0.07);
  paint.fillRect(0.276, -0.455, 0.024, 0.07);
}
