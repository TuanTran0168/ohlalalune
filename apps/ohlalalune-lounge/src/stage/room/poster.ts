import type { Scene, StageContent, StageCue } from "@ohlalalune/contracts";

import type { SingerKey } from "@/stage/performers/singerKey";
import type { SceneryKey } from "@/stage/sceneries/names";
import type { SeasonKey } from "@/stage/seasons";
import type { ThemeKey } from "@/stage/themes/names";
import { picture, type StageLook } from "@/stage/stageLook";

import { NOBODY_MOVES } from "./otherGuests";
import { RoomCamera } from "./roomCamera";

interface Dress extends Pick<Scene, "costumeKey" | "weather"> {
  singerKey: SingerKey;
}

/** The details of an evening are only known inside, so each place has its usual ones. */
const USUAL: Record<SceneryKey, Dress> = {
  velvet_room: { costumeKey: "violet_velvet_ao_dai", singerKey: "woman", weather: { kind: "smoke", intensity: 0.3 } },
  moonlit_wharf: { costumeKey: "ivory_ao_dai", singerKey: "woman_braid", weather: { kind: "fireflies", intensity: 0.6 } },
  pine_hill: { costumeKey: "emerald_gown", singerKey: "man_glasses", weather: { kind: "mist", intensity: 0.5 } },
  rainy_rooftop: { costumeKey: "midnight_gown", singerKey: "woman_bob", weather: { kind: "rain", intensity: 0.6 } },
  lantern_porch: { costumeKey: "jade_brocade_ao_dai", singerKey: "man", weather: { kind: "petals", intensity: 0.5 } },
  jazz_cellar: { costumeKey: "midnight_gown", singerKey: "woman_curly", weather: { kind: "smoke", intensity: 0.5 } },
  sunset_terrace: { costumeKey: "linen_casual", singerKey: "man_curly", weather: { kind: "clear", intensity: 0 } },
  cloud_garden: { costumeKey: "linen_casual", singerKey: "woman_braid", weather: { kind: "clear", intensity: 0 } },
  moon_ring_rooftop: { costumeKey: "pearl_silk", singerKey: "woman", weather: { kind: "smoke", intensity: 0.2 } },
  neon_club: { costumeKey: "tan_leather", singerKey: "man_bun", weather: { kind: "smoke", intensity: 0.4 } },
  golden_hall: { costumeKey: "champagne_gown", singerKey: "man_silver", weather: { kind: "clear", intensity: 0 } },
  valley_dome: { costumeKey: "blush_lace_ao_dai", singerKey: "woman_bob", weather: { kind: "mist", intensity: 0.3 } },
  beach_evening: { costumeKey: "linen_casual", singerKey: "man", weather: { kind: "clear", intensity: 0 } },
};
const SEED = 7;
/** Nobody presses anything on a picture, so the row for the actions lies below its edge. */
const HIDDEN_BELOW = 56;
/** Long enough for every light and the singer to have arrived. */
const SETTLED_SECONDS = 60;
const POSTER_TIME = 0;

interface Stage {
  cue: StageCue;
  content: StageContent;
}

/** A place as it looks while somebody sings there. */
function usualStage(sceneryKey: SceneryKey, accentColor: string, look: StageLook = {}): Stage {
  const { costumeKey, singerKey, weather } = USUAL[sceneryKey];
  const usual: Scene = {
    costumeKey,
    weather,
    moon: { phase: 0.4, altitude: 0.7 },
    flowerKey: "white_lotus",
    ambienceKey: "murmuring_guests",
    crowdSeed: SEED,
    accentColor,
  };
  const scene = picture(look, usual, sceneryKey);
  return {
    cue: {
      order: [0, 0, 0],
      sceneryKey,
      current: { segmentId: "poster", kind: "song", startsAtMilliseconds: POSTER_TIME, singerKey },
    },
    content: { showId: "", title: "", mode: "once", scenes: { [sceneryKey]: scene }, performances: {} },
  };
}

interface Poster {
  sceneryKey: SceneryKey;
  accentColor: string;
  seasonKey: SeasonKey | null;
  themeKey: ThemeKey;
  look?: StageLook | undefined;
}

/** Paints one moment of a place, with the code that draws the real room. */
export function paintPoster(canvas: HTMLCanvasElement, { accentColor, look, sceneryKey, seasonKey, themeKey }: Poster): void {
  const { content, cue } = usualStage(sceneryKey, accentColor, look);
  const scene = content.scenes[sceneryKey];
  if (!scene || !canvas.clientWidth) return;
  const camera = new RoomCamera(canvas);
  camera.resize(canvas.clientWidth, canvas.clientHeight + HIDDEN_BELOW);
  camera.moveTo({ sceneryKey, scene, seasonKey, themeKey });
  camera.drawRoom({
    cue,
    content,
    segment: cue.current,
    performance: null,
    stagingMode: undefined,
    serverNow: POSTER_TIME,
    deltaSeconds: SETTLED_SECONDS,
    isStill: true,
    others: NOBODY_MOVES,
    energy: null,
    blendedVideo: null,
  });
}
