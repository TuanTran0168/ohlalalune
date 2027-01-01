import type { SingerKey } from "@/stage/performers/singerKey";

/** How somebody hums. Only whole octaves: everybody sings in the key of the band. */
export interface Voice {
  transpose: 0 | -12;
  /** A longer throat resonates lower. */
  resonance: number;
  /** Loudness of the air that is heard next to the tone. */
  breath: number;
  /** How far a long note swings, in cents. */
  vibrato: number;
}

export const VOICES: Record<SingerKey, Voice> = {
  woman: { transpose: 0, resonance: 1, breath: 0.035, vibrato: 26 },
  woman_bob: { transpose: 0, resonance: 0.93, breath: 0.075, vibrato: 16 },
  woman_braid: { transpose: 0, resonance: 1.08, breath: 0.02, vibrato: 18 },
  woman_curly: { transpose: 0, resonance: 0.88, breath: 0.04, vibrato: 34 },
  man: { transpose: -12, resonance: 0.84, breath: 0.035, vibrato: 26 },
  man_curly: { transpose: -12, resonance: 0.92, breath: 0.03, vibrato: 20 },
  man_glasses: { transpose: -12, resonance: 0.87, breath: 0.06, vibrato: 14 },
  man_bun: { transpose: -12, resonance: 0.78, breath: 0.07, vibrato: 18 },
  man_silver: { transpose: -12, resonance: 0.74, breath: 0.045, vibrato: 36 },
};
