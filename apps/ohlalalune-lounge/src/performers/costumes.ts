import type { Scene } from "@ohlalalune/contracts";

import type { Cloth } from "./singerParts";

export interface Costume extends Cloth {
  /** A gown or a suit instead of an ao dai. */
  isFormal: boolean;
}

export const COSTUMES: Record<Scene["costumeKey"], Costume> = {
  ivory_ao_dai: { bright: [247, 227, 207], middle: [150, 104, 92], shadow: [58, 28, 34], isFormal: false },
  crimson_ao_dai: { bright: [214, 62, 74], middle: [128, 26, 42], shadow: [54, 10, 22], isFormal: false },
  midnight_gown: { bright: [70, 82, 162], middle: [32, 36, 88], shadow: [16, 16, 44], isFormal: true },
  emerald_gown: { bright: [84, 178, 140], middle: [26, 96, 78], shadow: [8, 40, 36], isFormal: true },
};
