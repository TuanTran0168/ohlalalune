/** What the surfaces of the themes are like. Each is made once, when somebody first sees it: most houses never use them. */
import { createLayer } from "./brush";
import type { Color } from "./color";
import { createClouds, createGrain, type Grain, GRAIN_SIZE, PLAIN } from "./inks";
import type { Random } from "./random";

const SEEDS = { leaf: 11, shell: 23, rubbed: 31, dots: 43, paper: 47, gouges: 53, wood: 59 };

export function onceNeeded<Value>(make: () => Value): () => Value {
  let made: Value | undefined;
  return () => (made ??= make());
}

/** Leaves of gold are laid side by side, and no two of them shine alike. */
export const LEAVES_ACROSS = 10;
const LEAF_SEAM = 1.4;
const OUT_OF_LINE = 5;

const leafTones = (random: Random) => {
  const size = GRAIN_SIZE / LEAVES_ACROSS;
  const tones = Array.from({ length: LEAVES_ACROSS * LEAVES_ACROSS }, () => 0.7 + random() * 0.42);
  const shifts = Array.from({ length: LEAVES_ACROSS }, () => random() * OUT_OF_LINE);
  const worn = createClouds(random, 37);
  return (x: number, y: number) => {
    const row = Math.floor(y / size);
    const along = (x + (shifts[row] ?? 0)) % GRAIN_SIZE;
    const column = Math.floor(along / size);
    const isSeam = along - column * size < LEAF_SEAM || y - row * size < LEAF_SEAM;
    return (tones[row * LEAVES_ACROSS + column] ?? 1) * (isSeam ? 0.86 : 1) + worn(x, y) * 0.06;
  };
};
export const leafGrain = onceNeeded(() => createGrain(SEEDS.leaf, leafTones));

/** Crushed eggshell: small pieces that were pressed apart, with the dark ground between them. */
const SHELLS_ACROSS = 52;
const SHELL_SEAM = 1.6;

const shellTones = (random: Random) => {
  const size = GRAIN_SIZE / SHELLS_ACROSS;
  const pieces = Array.from({ length: SHELLS_ACROSS ** 2 }, () => [random(), random(), 0.88 + random() * 0.14]);
  const pieceAt = (column: number, row: number) =>
    pieces[((row + SHELLS_ACROSS) % SHELLS_ACROSS) * SHELLS_ACROSS + ((column + SHELLS_ACROSS) % SHELLS_ACROSS)] ?? [];
  return (x: number, y: number) => {
    const [column, row] = [Math.floor(x / size), Math.floor(y / size)];
    let [nearest, second, tone] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, 1];
    for (let down = -1; down <= 1; down += 1) {
      for (let across = -1; across <= 1; across += 1) {
        const [right = 0, below = 0, own = 1] = pieceAt(column + across, row + down);
        const away = Math.hypot((column + across + right) * size - x, (row + down + below) * size - y);
        if (away < nearest) [nearest, second, tone] = [away, nearest, own];
        else if (away < second) second = away;
      }
    }
    return second - nearest < SHELL_SEAM ? tone * 0.66 : tone;
  };
};
export const shellGrain = onceNeeded(() => createGrain(SEEDS.shell, shellTones));

/** Lacquer is rubbed down with water until the layers below come through. */
const rubbedTones = (random: Random) => {
  const [wide, narrow, fine] = [createClouds(random, 6), createClouds(random, 17), createClouds(random, 128)];
  return (x: number, y: number) => 1 + wide(x, y) * 0.14 + narrow(x, y) * 0.07 + fine(x, y) * 0.07;
};
export const rubbedGrain = onceNeeded(() => createGrain(SEEDS.rubbed, rubbedTones));

/** Old presses had few inks, and made the colours between them with dots: every second row lies between two others. */
const DOTS_ACROSS = 64;

const dotTones = () => {
  const turn = (along: number) => (along / GRAIN_SIZE) * DOTS_ACROSS * Math.PI;
  return (x: number, y: number) => 1 + Math.cos(turn(x) + turn(y)) * Math.cos(turn(x) - turn(y)) * 0.98;
};
export const dotGrain = onceNeeded(() => createGrain(SEEDS.dots, dotTones));

/** Cheap paper takes the ink badly, and a few specks stay bare. */
const paperTones = (random: Random) => {
  const [wide, fine] = [createClouds(random, 11), createClouds(random, 256)];
  return (x: number, y: number) => {
    const speck = fine(x, y);
    return 1 + wide(x, y) * 0.05 + speck * 0.05 + (speck > 0.93 ? 0.22 : 0);
  };
};
export const paperGrain = onceNeeded(() => createGrain(SEEDS.paper, paperTones));

/** A gouge is pushed along the wood, so that the borders between two inks are long and pointed. */
const gougeTones = (random: Random) => {
  const [long, short] = [createClouds(random, 8, 128), createClouds(random, 14, 64)];
  return (x: number, y: number) => 1 + long(x, y) * 0.75 + short(x, y) * 0.25;
};
export const gougeGrain = onceNeeded(() => createGrain(SEEDS.gouges, gougeTones));

/** The rings of the plank show in every ink. */
const woodTones = (random: Random) => {
  const [bent, fine] = [createClouds(random, 4), createClouds(random, 11, 128)];
  return (x: number, y: number) => {
    const ring = Math.sin(((y + bent(x, y) * 26) / GRAIN_SIZE) * 36 * 2 * Math.PI);
    return 1 + ring * 0.045 + fine(x, y) * 0.07;
  };
};
export const woodGrain = onceNeeded(() => createGrain(SEEDS.wood, woodTones));

/** A grain as a picture: what is darker than usual in it, in this colour, and nothing else. */
export function asTexture(grain: Grain, dark: Color): HTMLCanvasElement {
  const { canvas, paint } = createLayer(GRAIN_SIZE, GRAIN_SIZE, 1);
  const picture = paint.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  grain.forEach((tone, index) => picture.data.set([...dark, Math.max(0, PLAIN - tone) * 2], index * 4));
  paint.putImageData(picture, 0, 0);
  return canvas;
}
