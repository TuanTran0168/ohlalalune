import type { Color } from "@/stage/drawing/color";

import { amplifier } from "./gear";
import { drawArm, drawHand, drawPerson, drawStandingLegs } from "./musician";
import { ELECTRIC_GUITARIST } from "./people";
import { type Body, mirrored, type Playing } from "./playing";
import { drawSolidGuitar, drawStrap, type SolidGuitar } from "./solidGuitar";
import { strokeAt } from "./strokes";

const BODY: Body = { hips: [0, -0.4], shoulders: [0, -0.745], half: 0.094, facing: 1 };
const SEA: Color = [38, 128, 136];
const GUITAR: SolidGuitar = { at: [0.045, -0.445], turn: 0.24, neck: 0.3, size: 1, strings: 6, color: SEA };
/** How far the hand goes over the strings. */
const STRUM = 0.045;

/** Stands with an electric guitar, in front of its amplifier. */
export const drawElectricGuitarist = mirrored((playing: Playing): void => {
  const { beat, colors, groove, nod, paint } = playing;
  amplifier(paint, colors, 0.1, 0.22, 0.25);
  drawStandingLegs(playing, BODY.hips, 0.062);
  drawPerson(playing, BODY, ELECTRIC_GUITARIST);
  drawStrap(playing, BODY, GUITAR);
  const fretting = drawArm(playing, BODY, ELECTRIC_GUITARIST, -1, [-0.155, -0.474 + nod * 0.5]);
  drawSolidGuitar(playing, GUITAR);
  // The fingers close around the neck.
  drawHand(playing, ELECTRIC_GUITARIST, fretting);
  drawArm(playing, BODY, ELECTRIC_GUITARIST, 1, [0.088, -0.468 + strokeAt(beat, 0.5) * STRUM * groove]);
});
