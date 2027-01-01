import { type Color, contrastOf, css, mix, parseColor, WHITE } from "@/stage/drawing/color";

const PANEL: Color = [27, 10, 16];
const RAISED: Color = [42, 18, 26];
const INK: Color = [22, 7, 12];
/** Words in the colour of the lamps are small, so they are well above the 4.5 to 1 of the guidelines. */
const EASY_TO_READ = 7.5;
const LIGHTER_STEP = 0.05;

/** The colours of the buttons and panels around a stage whose lamps have this one. */
export function lamplightOf(accentColor: string): Record<`--${string}`, string> {
  const accent = parseColor(accentColor);
  const panel = mix(PANEL, accent, 0.05);
  const raised = mix(RAISED, accent, 0.07);
  let lamp = accent;
  while (contrastOf(lamp, raised) < EASY_TO_READ) lamp = mix(lamp, WHITE, LIGHTER_STEP);
  const shine = (top: number, bottom: number) =>
    `linear-gradient(${css(mix(lamp, WHITE, top))}, ${css(mix(lamp, WHITE, bottom))})`;
  return {
    "--candle": css(lamp),
    "--lamplight": shine(0.42, 0),
    "--lamplight-touched": shine(0.6, 0.2),
    "--lamp-glow": `0 4px 22px ${css(lamp, 0.24)}`,
    "--on-light": css(mix(INK, accent, 0.16)),
    "--panel": css(panel),
    "--raised": css(raised),
    "--glass": css(mix(PANEL, accent, 0.09), 0.84),
    "--line": css(mix(lamp, WHITE, 0.3), 0.2),
    "--touched": css(mix(lamp, WHITE, 0.3), 0.13),
  };
}
