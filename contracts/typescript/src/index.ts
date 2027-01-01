import gestureCatalogue from "../../gestures.json" with { type: "json" };
import genreCatalogue from "../../genres.json" with { type: "json" };
import musicProviderCatalogue from "../../music-providers.json" with { type: "json" };
import sceneryCatalogue from "../../sceneries.json" with { type: "json" };
import singerCatalogue from "../../singers.json" with { type: "json" };
import stageLookCatalogue from "../../stage-looks.json" with { type: "json" };
import themeCatalogue from "../../themes.json" with { type: "json" };
import type { ServerMessage } from "./messages";

export type * from "./messages";

export type ServerMessageOf<Type extends ServerMessage["type"]> = Extract<ServerMessage, { type: Type }>;
export const GESTURES = gestureCatalogue.gestures;
export const GENRES = genreCatalogue.genres;
/** What kind of music the band plays when nobody chose another one. */
export const GENRES_OF_HOUSE_TUNES: Record<string, string> = genreCatalogue.houseTunes;
/** Places with music that a guest can link to. Not all of them let a whole room listen together. */
export const MUSIC_PROVIDERS = musicProviderCatalogue.musicProviders;
/** The fictional performers of the house. */
export const SINGERS = singerCatalogue.singers;
/** What a person can decide about the stage of an evening or a room. */
export const STAGE_LOOKS = stageLookCatalogue;
/** What the house can be drawn with. The first one is the usual look. */
export const THEMES = themeCatalogue.themes;
export const SCENERIES = sceneryCatalogue.sceneries;
