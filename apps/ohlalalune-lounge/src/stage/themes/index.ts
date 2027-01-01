import { lacquer } from "./lacquer";
import { loungeNight } from "./loungeNight";
import type { StageTheme } from "./theme";

const THEME_MODULES = {
  lounge_night: loungeNight,
  lacquer,
} satisfies Record<string, StageTheme>;

export type ThemeKey = keyof typeof THEME_MODULES;

export const USUAL_THEME: ThemeKey = "lounge_night";

/** The staff may choose a theme that this page is too old to know. */
export const isKnownTheme = (key: string): key is ThemeKey => key in THEME_MODULES;

export const findTheme = (key: ThemeKey): StageTheme => THEME_MODULES[key];
