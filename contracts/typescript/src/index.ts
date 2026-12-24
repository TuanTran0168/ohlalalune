import gestureCatalogue from "../../gestures.json" with { type: "json" };
import sceneryCatalogue from "../../sceneries.json" with { type: "json" };
import type { ServerMessage } from "./messages";

export type * from "./messages";

export type ServerMessageOf<Type extends ServerMessage["type"]> = Extract<ServerMessage, { type: Type }>;
export const GESTURES = gestureCatalogue.gestures;
export const SCENERIES = sceneryCatalogue.sceneries;
