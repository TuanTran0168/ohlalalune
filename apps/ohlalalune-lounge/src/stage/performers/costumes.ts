import type { Scene } from "@ohlalalune/contracts";

import type { Cloth } from "./singerParts";

/** An ao dai, a gown or a suit, or what one wears in a garden. */
export type Cut = "ao_dai" | "formal" | "casual";

export interface Costume extends Cloth {
  cut: Cut;
}

export const COSTUMES: Record<Scene["costumeKey"], Costume> = {
  ivory_ao_dai: { bright: [247, 227, 207], middle: [150, 104, 92], shadow: [58, 28, 34], cut: "ao_dai" },
  crimson_ao_dai: { bright: [214, 62, 74], middle: [128, 26, 42], shadow: [54, 10, 22], cut: "ao_dai" },
  midnight_gown: { bright: [70, 82, 162], middle: [32, 36, 88], shadow: [16, 16, 44], cut: "formal" },
  emerald_gown: { bright: [84, 178, 140], middle: [26, 96, 78], shadow: [8, 40, 36], cut: "formal" },
  champagne_gown: { bright: [250, 224, 178], middle: [190, 142, 92], shadow: [92, 58, 40], cut: "formal" },
  linen_casual: { bright: [252, 244, 230], middle: [206, 186, 164], shadow: [120, 98, 84], cut: "casual" },
};
