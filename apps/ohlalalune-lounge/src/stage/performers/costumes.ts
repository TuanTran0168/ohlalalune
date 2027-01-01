import type { Scene } from "@ohlalalune/contracts";

import type { Cloth } from "./singerParts";

/** An ao dai, a gown or a suit, what one wears in a garden, a loose dress or shirt of silk, or a jacket over jeans. */
export type Cut = "ao_dai" | "formal" | "casual" | "silk" | "street";

export interface Costume extends Cloth {
  cut: Cut;
  /** The silk of the wound ring that women wear on their hair with it. */
  headdress?: Cloth;
}

export const COSTUMES: Record<Scene["costumeKey"], Costume> = {
  ivory_ao_dai: { bright: [247, 227, 207], middle: [150, 104, 92], shadow: [58, 28, 34], cut: "ao_dai" },
  crimson_ao_dai: { bright: [214, 62, 74], middle: [128, 26, 42], shadow: [54, 10, 22], cut: "ao_dai" },
  midnight_gown: { bright: [70, 82, 162], middle: [32, 36, 88], shadow: [16, 16, 44], cut: "formal" },
  emerald_gown: { bright: [84, 178, 140], middle: [26, 96, 78], shadow: [8, 40, 36], cut: "formal" },
  champagne_gown: { bright: [250, 224, 178], middle: [190, 142, 92], shadow: [92, 58, 40], cut: "formal" },
  linen_casual: { bright: [252, 244, 230], middle: [206, 186, 164], shadow: [120, 98, 84], cut: "casual" },
  blush_lace_ao_dai: {
    bright: [255, 236, 232],
    middle: [236, 170, 172],
    shadow: [198, 78, 104],
    cut: "ao_dai",
    fabric: "lace",
  },
  violet_velvet_ao_dai: {
    bright: [132, 62, 150],
    middle: [82, 30, 102],
    shadow: [34, 10, 48],
    cut: "ao_dai",
    fabric: "velvet",
    headdress: { bright: [226, 170, 84], middle: [164, 108, 46], shadow: [84, 48, 22] },
  },
  jade_brocade_ao_dai: {
    bright: [62, 150, 116],
    middle: [22, 92, 74],
    shadow: [8, 40, 36],
    cut: "ao_dai",
    fabric: "brocade",
    headdress: { bright: [62, 150, 116], middle: [22, 92, 74], shadow: [8, 40, 36] },
  },
  pearl_silk: { bright: [250, 236, 218], middle: [212, 186, 168], shadow: [122, 94, 92], cut: "silk", fabric: "silk" },
  teal_velvet: { bright: [42, 142, 150], middle: [14, 78, 90], shadow: [6, 30, 40], cut: "formal", fabric: "velvet" },
  tan_leather: { bright: [188, 120, 72], middle: [122, 70, 40], shadow: [50, 26, 18], cut: "street", fabric: "leather" },
};
