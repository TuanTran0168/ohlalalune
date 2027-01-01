import { type Color, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { paintTowers, TOWN_LIGHTS } from "@/stage/sceneries/materials";
import { paintTree } from "@/stage/sceneries/openAir";
import { fillRectangle, fillSky, halo, paintStars } from "@/stage/sceneries/pieces";
import type { DoorPlace, Entrance } from "@/stage/sceneries/scenery";

import { paintSteps, SIDES, strokeNeon } from "./parts";

const SKY = ["#070b1e", "#141d44", "#34356a", "#8a5a78"] as const;
const RING: Color = [255, 214, 150];
const LEAVES: readonly Color[] = [
  [18, 34, 36],
  [28, 50, 46],
  [42, 70, 56],
];
/** The light runs around the ring once in this many seconds. */
const LAP_SECONDS = 9;

const ringOf = ({ ground, top, unit, x }: DoorPlace) => {
  const radius = (ground - top) / 2 + unit * 0.05;
  return { x, y: ground - radius + unit * 0.08, radius };
};

/** A ring of light as tall as a house. Its foot is sunk into the roof, and the guest walks through it. */
export const moonRingRooftopEntrance: Entrance = {
  ground: 0.75,
  sign: { color: "#ffe9c4", glow: "#f0a850", light: "#fffaf0" },
  doorway: { width: 1, height: 1.14, lift: 0.1, opens: "open" },
  paintStreet({ layout: { height, width }, paint, random }, { street, unit, x }) {
    fillSky(paint, width, street, SKY);
    paintStars(paint, random, width, street * 0.5, 90);
    halo(paint, x, street, unit * 2.2, [255, 150, 120], 0.35);
    paintTowers(paint, random, width, street, height * 0.34, "#1a1c3e", TOWN_LIGHTS);
    paintTowers(paint, random, width, street, height * 0.2, "#10122c", TOWN_LIGHTS);
    fillRectangle(paint, 0, street - unit * 0.16, width, unit * 0.16, ["#2e2c48", "#1a1a2e"]);
    for (const side of SIDES) {
      const planter = x + side * unit * 1.16;
      paintTree(paint, random, planter, street - unit * 0.16, unit * 0.92, LEAVES);
      fillRectangle(paint, planter - unit * 0.17, street - unit * 0.22, unit * 0.34, unit * 0.22, ["#54507a", "#2a2846"]);
    }
  },
  paintGate({ paint }, door) {
    const ring = ringOf(door);
    halo(paint, ring.x, ring.y, ring.radius * 2.1, RING, 0.5);
    // The steps cover the foot of the ring.
    const gap = Math.asin(Math.min(1, (door.ground - ring.y) / ring.radius));
    strokeNeon(paint, RING, door.unit * 0.034, 1, () => paint.arc(ring.x, ring.y, ring.radius, Math.PI - gap, gap));
    // A pool of light where the guest will stand.
    halo(paint, ring.x, door.ground, ring.radius * 0.7, WHITE, 0.25);
    paintSteps(paint, { ...door, width: door.unit * 0.9 }, 3, 0.3, ["#6a6590", "#35325a"]);
  },
  drawLife({ brush, door, drift }) {
    const { radius, x, y } = ringOf(door);
    const turn = (drift / LAP_SECONDS) * FULL_TURN;
    brush.addLight(() => {
      for (const half of [0, Math.PI]) {
        const angle = turn + half;
        const lightY = y + Math.sin(angle) * radius;
        if (lightY > door.ground) continue;
        brush.glow(x + Math.cos(angle) * radius, lightY, door.unit * 0.24, door.unit * 0.24, WHITE, 0.7);
      }
    });
    for (const side of SIDES)
      for (let light = 0; light < 12; light += 1) {
        const angle = light * 2.4;
        const away = Math.sqrt((light + 0.5) / 12) * door.unit * 0.27;
        const shine = 0.4 + 0.4 * Math.sin(drift * 1.1 + light * 1.7);
        brush.addLight(() =>
          brush.glow(
            x + side * door.unit * 1.16 + Math.cos(angle) * away,
            door.street - door.unit * 0.8 + Math.sin(angle) * away,
            door.unit * 0.05,
            door.unit * 0.05,
            RING,
            shine,
          ),
        );
      }
  },
};
