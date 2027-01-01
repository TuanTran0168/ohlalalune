import { lacquer } from "./lacquer";
import { loungeNight } from "./loungeNight";
import type { ThemeKey } from "./names";
import { oldPrint } from "./oldPrint";
import type { StageTheme } from "./theme";
import { woodcut } from "./woodcut";

const THEME_MODULES: Record<ThemeKey, StageTheme> = {
  lounge_night: loungeNight,
  lacquer,
  old_print: oldPrint,
  woodcut,
};

export const findTheme = (key: ThemeKey): StageTheme => THEME_MODULES[key];
