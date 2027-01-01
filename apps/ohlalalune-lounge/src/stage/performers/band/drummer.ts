import type { Paint } from "@/stage/drawing/brush";
import { type Color, css, mix, WHITE } from "@/stage/drawing/color";
import { FULL_TURN } from "@/stage/drawing/numbers";
import { inside, soft } from "@/stage/performers/modelling";

import { cymbal, lacquer, oval, rod, tripod } from "./gear";
import { type BandColors, underLamps } from "./light";
import { drawArm, drawPerson } from "./musician";
import { DRUMMER } from "./people";
import type { Body, Playing } from "./playing";
import { strokeAt } from "./strokes";

const RISER = 0.1;
const SHELL: Color = [150, 26, 38];
const HEAD: Color = [244, 236, 224];
const BODY: Body = { hips: [0, -0.3], shoulders: [0, -0.61], half: 0.1, facing: 0 };
const BASS_DRUM = { y: -0.178, radius: 0.172 } as const;
const LUGS = 8;

/** A full kit on its riser: bass drum, three toms, snare, hi-hat, two crashes and a ride. */
export function drawDrummer(playing: Playing): void {
  const { beat, colors, groove, paint } = playing;
  drawRiser(paint, colors);
  paint.save();
  paint.translate(0, -RISER);

  const ride = strokeAt(beat, 1) * groove;
  const snare = strokeAt(beat, 2, 1) * groove;
  const crash = strokeAt(beat, 8) * groove;
  // Behind whoever plays.
  tripod(paint, colors, -0.235, -0.7);
  tripod(paint, colors, 0.225, -0.72);
  cymbal(paint, colors, -0.235, -0.7, 0.108, -0.16 + crash * 0.14);
  cymbal(paint, colors, 0.225, -0.72, 0.112, 0.15);
  drawPerson(playing, BODY, DRUMMER);

  tripod(paint, colors, 0.375, -0.52);
  cymbal(paint, colors, 0.375, -0.52, 0.125, 0.1 - ride * 0.07);
  tripod(paint, colors, -0.365, -0.47, 0.045);
  // The two halves of a hi-hat meet on the beat in between.
  const open = (1 - strokeAt(beat, 1, 0.5)) * 0.01 * groove;
  cymbal(paint, colors, -0.365, -0.446, 0.084, 0);
  cymbal(paint, colors, -0.365, -0.458 - open, 0.084, 0);

  drum(paint, colors, { x: 0.27, y: -0.285, radius: 0.1, depth: 0.175, feet: true });
  tripod(paint, colors, -0.232, -0.2, 0.05);
  drum(paint, colors, { x: -0.232, y: -0.31, radius: 0.083, depth: 0.062, isSteel: true });
  rod(
    paint,
    [
      [-0.05, -0.4],
      [0, -0.33],
      [0.05, -0.4],
    ],
    0.012,
    colors.chrome,
  );
  drum(paint, colors, { x: -0.096, y: -0.462, radius: 0.074, depth: 0.084 });
  drum(paint, colors, { x: 0.09, y: -0.462, radius: 0.08, depth: 0.09 });
  drawBassDrum(paint, colors, strokeAt(beat, 2) * groove);

  const hands = [
    { side: -1, wrist: [-0.18, -0.425 - (1 - snare) * 0.06], tip: [-0.25, -0.318 - (1 - snare) * 0.075] },
    { side: 1, wrist: [0.235, -0.56 - (1 - ride) * 0.035], tip: [0.335, -0.535 - (1 - ride) * 0.055] },
  ] as const;
  for (const { side, tip, wrist } of hands) {
    rod(paint, [[wrist[0] - side * 0.018, wrist[1] - 0.008], wrist, tip], 0.0085, colors.wood);
    drawArm(playing, BODY, DRUMMER, side, wrist, side < 0 ? { elbow: "out", seen: 0.86 } : {});
  }
  paint.restore();
}

/** A black box with a carpet on it, and a strip of light along its edge. */
function drawRiser(paint: Paint, colors: BandColors): void {
  paint.fillStyle = colors.black;
  paint.beginPath();
  paint.roundRect(-0.46, -RISER, 0.92, RISER, 0.008);
  paint.fill();
  paint.fillStyle = css(underLamps(colors, [92, 30, 36], 0.12));
  paint.beginPath();
  paint.ellipse(0, -RISER + 0.006, 0.45, 0.012, 0, Math.PI, FULL_TURN);
  paint.fill();
  const strip = mix(colors.light, WHITE, 0.25);
  paint.fillStyle = css(strip, 0.35 + colors.brightness * 0.55);
  paint.fillRect(-0.45, -RISER + 0.008, 0.9, 0.0045);
  soft(paint, 0, -RISER + 0.012, 0.48, 0.05, strip, 0.28 * colors.brightness);
}

interface Drum {
  x: number;
  y: number;
  radius: number;
  depth: number;
  isSteel?: boolean;
  /** Stands on the floor by itself. */
  feet?: boolean;
}

/** A drum seen from a little above: its head, two hoops, and a shell with lugs. */
function drum(paint: Paint, colors: BandColors, { depth, feet = false, isSteel = false, radius, x, y }: Drum): void {
  const squash = radius * 0.27;
  const bottom = y + depth;
  if (feet) {
    for (const side of [-0.88, 0, 0.88]) {
      const footX = x + side * radius;
      rod(
        paint,
        [
          [footX, y + 0.06],
          [footX, -0.008],
        ],
        0.008,
        colors.chrome,
      );
    }
  }
  paint.fillStyle = lacquer(paint, colors, isSteel ? [206, 202, 212] : SHELL, x - radius, x + radius);
  paint.beginPath();
  paint.moveTo(x - radius, y);
  paint.lineTo(x - radius, bottom);
  paint.ellipse(x, bottom, radius, squash, 0, Math.PI, 0, true);
  paint.lineTo(x + radius, y);
  paint.closePath();
  paint.fill();
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0085;
  paint.beginPath();
  paint.ellipse(x, bottom, radius, squash, 0, 0, Math.PI);
  paint.stroke();
  // Lugs follow the curve of the shell.
  paint.lineWidth = 0.0055;
  paint.beginPath();
  for (const share of [-0.78, -0.3, 0.3, 0.78]) {
    const lugX = x + share * radius;
    const curve = Math.sqrt(1 - share ** 2) * squash;
    paint.moveTo(lugX, y + curve + 0.006);
    paint.lineTo(lugX, bottom + curve);
  }
  paint.stroke();
  oval(paint, x, y, radius * 1.04, squash * 1.08, colors.chrome);
  oval(paint, x, y - 0.002, radius * 0.95, squash * 0.9, css(underLamps(colors, HEAD, 0.16)));
  soft(paint, x - radius * 0.3, y - 0.004, radius * 0.5, squash * 0.5, WHITE, 0.35 * colors.brightness);
}

function drawBassDrum(paint: Paint, colors: BandColors, kick: number): void {
  const { radius, y } = BASS_DRUM;
  for (const side of [-1, 1]) {
    rod(
      paint,
      [
        [side * radius * 0.86, y + 0.06],
        [side * (radius + 0.03), -0.006],
      ],
      0.009,
      colors.chrome,
    );
  }
  paint.fillStyle = lacquer(paint, colors, SHELL, -radius, radius);
  paint.beginPath();
  paint.arc(0, y, radius + 0.012, 0, FULL_TURN);
  paint.fill();
  paint.strokeStyle = colors.chrome;
  paint.lineWidth = 0.0035;
  paint.beginPath();
  paint.arc(0, y, radius, 0, FULL_TURN);
  paint.stroke();
  const head = underLamps(colors, [26, 20, 25], 0.1);
  paint.fillStyle = css(head);
  paint.beginPath();
  paint.arc(0, y, radius - 0.006, 0, FULL_TURN);
  paint.fill();
  inside(paint, () => {
    soft(paint, -0.06, y - 0.09, 0.12, 0.08, WHITE, 0.16 * colors.brightness);
    soft(paint, 0, y, radius * (0.7 + kick * 0.25), radius * (0.7 + kick * 0.25), colors.light, 0.16 + kick * 0.16);
  });
  // A crescent of the house on the front.
  const gold = css(underLamps(colors, [238, 190, 104], 0.2));
  paint.strokeStyle = gold;
  paint.lineWidth = 0.004;
  paint.beginPath();
  paint.arc(0, y, radius * 0.56, 0, FULL_TURN);
  paint.stroke();
  paint.fillStyle = gold;
  paint.beginPath();
  paint.arc(0, y, radius * 0.34, Math.PI * 0.32, Math.PI * 1.68);
  paint.arc(radius * 0.13, y, radius * 0.25, Math.PI * 1.62, Math.PI * 0.38, true);
  paint.closePath();
  paint.fill();
  paint.fillStyle = colors.chrome;
  paint.beginPath();
  for (let lug = 0; lug < LUGS; lug += 1) {
    const angle = ((lug + 0.5) / LUGS) * FULL_TURN;
    const [lugX, lugY] = [Math.cos(angle) * (radius + 0.005), y + Math.sin(angle) * (radius + 0.005)];
    paint.moveTo(lugX + 0.008, lugY);
    paint.arc(lugX, lugY, 0.008, 0, FULL_TURN);
  }
  paint.fill();
}
