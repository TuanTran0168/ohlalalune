/** Who is in which band. The stage draws them, and the house band sounds like them. */
import type { Scene } from "@ohlalalune/contracts";

/** Adding somebody who is not drawn, or who makes no sound, does not compile. */
export type MusicianKey =
  | "pianist"
  | "bassist"
  | "guitarist"
  | "electric_guitarist"
  | "electric_bassist"
  | "keyboardist"
  | "cajonist"
  | "drummer"
  | "saxophonist"
  | "trumpeter"
  | "violinist"
  | "cellist"
  | "accordionist"
  | "zither_player"
  | "flutist";

/** Where one musician stands, from the middle of the stage. */
export interface Stand {
  musician: MusicianKey;
  /** The largest share of half the stage, and the largest number of singer sizes. */
  share: number;
  distance: number;
  /** How far behind the front of the stage, in singer sizes. People further back are smaller. */
  depth: number;
  scale: number;
  /** Leaves the stage where half of it is narrower than this many singer sizes. */
  needs?: number;
}

/** Adding a band to the contracts without placing it does not compile. */
export type LineUpKey = NonNullable<Scene["bandKey"]>;

/** What kind of evening it is, which decides what the band wears. */
export type Occasion = "house" | "evening" | "street" | "heritage";

export const OCCASIONS: Record<LineUpKey, Occasion> = {
  lounge: "evening",
  acoustic: "street",
  full: "evening",
  modern: "street",
  hillside: "house",
  brass: "house",
  strings: "evening",
  piano_solo: "evening",
  jazz_trio: "house",
  guitar_duo: "house",
  folk: "heritage",
  cafe: "house",
  salon: "evening",
};

/** Whoever stands behind comes first. */
export const LINE_UPS = {
  /** A grand piano, a guitar and a double bass: the classic lounge. */
  lounge: [
    { musician: "pianist", share: -0.62, distance: 1.08, depth: 0.035, scale: 1 },
    { musician: "bassist", share: 0.72, distance: 1.2, depth: 0.05, scale: 1 },
    { musician: "guitarist", share: 0.38, distance: 0.62, depth: 0.03, scale: 0.96 },
  ],
  /** What fits in the back of a car: for terraces and gardens. */
  acoustic: [
    { musician: "keyboardist", share: -0.5, distance: 0.76, depth: 0.06, scale: 0.94 },
    { musician: "cajonist", share: 0.8, distance: 1.18, depth: 0.05, scale: 0.98 },
    { musician: "guitarist", share: 0.4, distance: 0.6, depth: 0.03, scale: 0.98 },
  ],
  /** A grand piano, drums on a riser and a saxophone, for the bigger stages. */
  full: [
    { musician: "drummer", share: 0.5, distance: 0.74, depth: 0.1, scale: 0.88 },
    { musician: "pianist", share: -0.66, distance: 1.22, depth: 0.04, scale: 1 },
    { musician: "bassist", share: 0.94, distance: 1.45, depth: 0.05, scale: 0.98, needs: 1.5 },
    { musician: "saxophonist", share: -0.36, distance: 0.52, depth: 0.03, scale: 0.96, needs: 1.5 },
    { musician: "electric_guitarist", share: 1.1, distance: 1.95, depth: 0.03, scale: 0.94, needs: 2.1 },
  ],
  /** What plays at most evenings today: everything with a cable. */
  modern: [
    { musician: "drummer", share: 0.5, distance: 0.72, depth: 0.1, scale: 0.88 },
    { musician: "keyboardist", share: -0.5, distance: 0.72, depth: 0.06, scale: 0.96 },
    { musician: "electric_guitarist", share: 0.88, distance: 1.34, depth: 0.03, scale: 0.97, needs: 1.25 },
    { musician: "saxophonist", share: -0.88, distance: 1.24, depth: 0.03, scale: 0.97, needs: 1.25 },
    { musician: "electric_bassist", share: -1.1, distance: 1.72, depth: 0.05, scale: 0.97, needs: 2 },
  ],
  /** Small drums, a violin and a wooden guitar: what sounds well where there are no walls. */
  hillside: [
    { musician: "drummer", share: 0.5, distance: 0.72, depth: 0.1, scale: 0.86 },
    { musician: "keyboardist", share: -0.5, distance: 0.72, depth: 0.06, scale: 0.96 },
    { musician: "violinist", share: -0.88, distance: 1.24, depth: 0.03, scale: 0.97, needs: 1.25 },
    { musician: "guitarist", share: 0.88, distance: 1.3, depth: 0.03, scale: 0.97, needs: 1.25 },
    { musician: "electric_bassist", share: -1.1, distance: 1.72, depth: 0.05, scale: 0.97, needs: 2 },
  ],
  /** Horns in front of a rhythm section: for swing and for cellars. */
  brass: [
    { musician: "drummer", share: 0.5, distance: 0.72, depth: 0.1, scale: 0.88 },
    { musician: "pianist", share: -0.66, distance: 1.24, depth: 0.04, scale: 1 },
    { musician: "saxophonist", share: -0.36, distance: 0.52, depth: 0.03, scale: 0.97, needs: 1.4 },
    { musician: "trumpeter", share: 0.94, distance: 1.36, depth: 0.03, scale: 0.97, needs: 1.4 },
    { musician: "bassist", share: 1.1, distance: 1.78, depth: 0.05, scale: 0.98, needs: 2 },
  ],
  /** For the quiet evenings. */
  strings: [
    { musician: "pianist", share: -0.62, distance: 1.08, depth: 0.035, scale: 1 },
    { musician: "guitarist", share: 0.88, distance: 1.16, depth: 0.04, scale: 0.98, needs: 1.1 },
    { musician: "violinist", share: 0.48, distance: 0.58, depth: 0.03, scale: 0.97 },
  ],
  /** Nobody but a grand piano, close to the singer. */
  piano_solo: [{ musician: "pianist", share: -0.5, distance: 0.8, depth: 0.03, scale: 1.04 }],
  jazz_trio: [
    { musician: "drummer", share: 0.46, distance: 0.66, depth: 0.09, scale: 0.88 },
    { musician: "pianist", share: -0.62, distance: 1.06, depth: 0.035, scale: 1 },
    { musician: "bassist", share: 0.88, distance: 1.36, depth: 0.04, scale: 1 },
  ],
  guitar_duo: [
    { musician: "cajonist", share: -0.5, distance: 0.7, depth: 0.04, scale: 1 },
    { musician: "guitarist", share: 0.46, distance: 0.66, depth: 0.03, scale: 1 },
  ],
  /** The old instruments of the country with a guitar: for lanterns and tiled roofs. */
  folk: [
    { musician: "zither_player", share: -0.56, distance: 0.84, depth: 0.05, scale: 1 },
    { musician: "guitarist", share: 0.92, distance: 1.22, depth: 0.03, scale: 0.97, needs: 1.15 },
    { musician: "flutist", share: 0.5, distance: 0.62, depth: 0.04, scale: 0.97 },
    { musician: "bassist", share: -1.1, distance: 1.66, depth: 0.05, scale: 0.97, needs: 2 },
  ],
  /** What plays on a square with a fountain. */
  cafe: [
    { musician: "guitarist", share: 0.48, distance: 0.68, depth: 0.04, scale: 0.98 },
    { musician: "accordionist", share: -0.44, distance: 0.6, depth: 0.03, scale: 0.97 },
    { musician: "violinist", share: 0.94, distance: 1.28, depth: 0.03, scale: 0.96, needs: 1.25 },
    { musician: "bassist", share: -0.96, distance: 1.26, depth: 0.05, scale: 0.98, needs: 1.25 },
  ],
  /** A chamber orchestra of four, for a hall with chandeliers. */
  salon: [
    { musician: "bassist", share: 1.1, distance: 1.78, depth: 0.06, scale: 0.97, needs: 2 },
    { musician: "pianist", share: -0.66, distance: 1.16, depth: 0.04, scale: 1 },
    { musician: "violinist", share: 0.9, distance: 1.26, depth: 0.04, scale: 0.97, needs: 1.15 },
    { musician: "cellist", share: 0.5, distance: 0.64, depth: 0.03, scale: 1 },
  ],
} satisfies Record<LineUpKey, readonly Stand[]>;
