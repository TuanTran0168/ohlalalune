import { soften } from "@/stage/drawing/soften";
import { paintHouseMoon } from "@/stage/room/houseMoon";
import { drawBeams, drawFloor } from "@/stage/room/stageFloor";

import type { StageTheme, StillLayer } from "./theme";

/** The eyes of a guest are on the singer: what is behind is soft and darker, in pixels and from 0 to 1. */
const BEHIND_THE_SINGER = {
  indoors: { softness: 2.6, shade: 0.36 },
  outdoors: { softness: 1.8, shade: 0.16 },
};
const HANGING_SOFTNESS = 2;

/** The usual look: warm lamps in the haze, and a polished floor. */
export const loungeNight: StageTheme = {
  hasButtonsInLamplight: true,
  finishBackdrop({ canvas, isUnderTheSky, pixelRatio }: StillLayer) {
    const { shade, softness } = BEHIND_THE_SINGER[isUnderTheSky ? "outdoors" : "indoors"];
    soften(canvas, softness * pixelRatio);
    const paint = canvas.getContext("2d");
    if (!paint) return;
    paint.fillStyle = `rgba(6,2,10,${shade})`;
    paint.fillRect(0, 0, canvas.width, canvas.height);
  },
  finishHanging: ({ canvas, pixelRatio }) => soften(canvas, HANGING_SOFTNESS * pixelRatio),
  finishFront: () => {},
  wallAtNight: [12, 10, 42],
  audienceShade: { color: [6, 2, 10], strength: 0.3 },
  moon: {
    isEverywhere: false,
    brightness: 0.8,
    paint(canvas) {
      paintHouseMoon(canvas);
      soften(canvas.paint.canvas, HANGING_SOFTNESS * canvas.paint.getTransform().a);
    },
  },
  drawFloor,
  drawLamps: drawBeams,
  haze: 1,
  toneOf: (light) => light,
  dress: (costume) => costume,
  singer: {},
  band: {},
};
