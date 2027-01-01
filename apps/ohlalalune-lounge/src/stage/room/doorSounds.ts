import type { GuestSound } from "@/playback/guestSounds";
import type { SceneryKey } from "@/stage/sceneries/names";

/** What a guest hears when the way in of a place opens. */
export const DOOR_SOUNDS: Record<SceneryKey, GuestSound> = {
  beach_evening: "sea_wave",
  cloud_garden: "garden_gate",
  golden_hall: "heavy_door",
  jazz_cellar: "heavy_door",
  lantern_porch: "wooden_boards",
  moonlit_wharf: "water_steps",
  moon_ring_rooftop: "wind_chime",
  neon_club: "sliding_door",
  pine_hill: "wind_chime",
  rainy_rooftop: "lift_bell",
  sunset_terrace: "garden_gate",
  valley_dome: "curtain_rings",
  velvet_room: "curtain_rings",
};
