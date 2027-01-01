/** What pages need to know about a theme. Drawing with it is heavy, and stays with the stage. */
const THEME_KEYS = ["lounge_night", "lacquer", "old_print", "woodcut"] as const;

export type ThemeKey = (typeof THEME_KEYS)[number];

export const USUAL_THEME: ThemeKey = "lounge_night";

/** The staff may choose a theme that this page is too old to know. */
export const isKnownTheme = (key: string): key is ThemeKey => (THEME_KEYS as readonly string[]).includes(key);
