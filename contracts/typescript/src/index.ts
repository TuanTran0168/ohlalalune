import gestureCatalogue from "../../gestures.json" with { type: "json" };
import genreCatalogue from "../../genres.json" with { type: "json" };
import sceneryCatalogue from "../../sceneries.json" with { type: "json" };
import type { ServerMessage } from "./messages";

export type * from "./messages";

export type ServerMessageOf<Type extends ServerMessage["type"]> = Extract<ServerMessage, { type: Type }>;
export const GESTURES = gestureCatalogue.gestures;
export const GENRES = genreCatalogue.genres;
/** What kind of music the band plays when nobody chose another one. */
export const GENRES_OF_HOUSE_TUNES: Record<string, string> = genreCatalogue.houseTunes;
export const SCENERIES = sceneryCatalogue.sceneries;
