import type { Color } from "@/stage/drawing/color";

import { drawDeepStrings } from "./deepStrings";
import { drawArm, drawPerson, drawStandingLegs } from "./musician";
import { type Body, mirrored } from "./playing";
import { strokeAt } from "./strokes";

const VARNISH: Color = [170, 74, 32];
const BODY: Body = { hips: [0.115, -0.4], shoulders: [0.105, -0.75], half: 0.102, facing: 1 };

/** A double bass, plucked. */
export const drawBassist = mirrored((playing, musician) => {
  const { beat, groove, nod, paint } = playing;
  drawStandingLegs(playing, BODY.hips);
  drawPerson(playing, BODY, musician);

  paint.save();
  paint.rotate(-0.07);
  drawDeepStrings(playing, VARNISH);
  paint.restore();

  drawArm(playing, BODY, musician, -1, [-0.03, -0.775 + nod]);
  drawArm(playing, BODY, musician, 1, [0.04 + strokeAt(beat, 1) * 0.02 * groove, -0.465]);
});
