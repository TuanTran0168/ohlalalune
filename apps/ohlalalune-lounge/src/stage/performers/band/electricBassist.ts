import type { Color } from "@/stage/drawing/color";

import { drawArm, drawHand, drawPerson, drawStandingLegs } from "./musician";
import { ELECTRIC_BASSIST } from "./people";
import { type Body, mirrored, type Playing } from "./playing";
import { drawSolidGuitar, drawStrap, type SolidGuitar } from "./solidGuitar";
import { strokeAt } from "./strokes";

const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.755], half: 0.104, facing: 1 };
const SUNBURST: Color = [176, 82, 30];
const BASS: SolidGuitar = { at: [0.05, -0.43], turn: 0.3, neck: 0.37, size: 1.08, strings: 4, color: SUNBURST };

/** Stands with an electric bass, whose neck is a third longer than that of a guitar. */
export const drawElectricBassist = mirrored((playing: Playing): void => {
  const { beat, groove, nod } = playing;
  drawStandingLegs(playing, BODY.hips, 0.066);
  drawPerson(playing, BODY, ELECTRIC_BASSIST);
  drawStrap(playing, BODY, BASS);
  const fretting = drawArm(playing, BODY, ELECTRIC_BASSIST, -1, [-0.172, -0.483 + nod * 0.5]);
  drawSolidGuitar(playing, BASS);
  drawHand(playing, ELECTRIC_BASSIST, fretting);
  drawArm(playing, BODY, ELECTRIC_BASSIST, 1, [0.096 - strokeAt(beat, 1) * 0.014 * groove, -0.458]);
});
