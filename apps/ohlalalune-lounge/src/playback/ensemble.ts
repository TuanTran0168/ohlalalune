import { LINE_UPS, type LineUpKey, type MusicianKey } from "@/stage/performers/band/lineUps";

import { CAJON, type Drums, KIT } from "./instruments/drums";
import { accordion, electricPiano, lowKeys, pad, piano } from "./instruments/keys";
import {
  acousticGuitar,
  doubleBass,
  electricBass,
  electricGuitar,
  electricLead,
  guitarThumb,
  zither,
} from "./instruments/pluckedStrings";
import { bambooFlute, cello, saxophone, trumpet, violin } from "./instruments/singingLines";
import type { Play } from "./instruments/studio";

interface Accompanist {
  kind: "guitar" | "keys";
  play: Play;
}

/** Somebody who can carry the tune while the singer breathes. */
export interface Soloist {
  play: Play;
  /** Where the tune lies well on the instrument, from where it is sung. */
  tuneAt: 0 | -12;
  /** Where answers and long notes stay out of the way of the singer. */
  answersAt: 0 | 12;
  canHold: boolean;
}

/** What one musician can do. A new one is one entry in the table below. */
interface Skills {
  bass?: Play;
  chords?: Accompanist;
  drums?: Drums;
  pad?: typeof pad;
  solo?: Soloist;
}

const SKILLS: Record<MusicianKey, Skills> = {
  pianist: { chords: { kind: "keys", play: piano }, bass: lowKeys },
  keyboardist: { chords: { kind: "keys", play: electricPiano }, bass: lowKeys, pad },
  guitarist: { chords: { kind: "guitar", play: acousticGuitar }, bass: guitarThumb },
  electric_guitarist: {
    chords: { kind: "guitar", play: electricGuitar },
    solo: { play: electricLead, tuneAt: 0, answersAt: 12, canHold: false },
  },
  bassist: { bass: doubleBass },
  electric_bassist: { bass: electricBass },
  drummer: { drums: KIT },
  cajonist: { drums: CAJON },
  saxophonist: { solo: { play: saxophone, tuneAt: -12, answersAt: 0, canHold: true } },
  trumpeter: { solo: { play: trumpet, tuneAt: 0, answersAt: 0, canHold: true } },
  violinist: { solo: { play: violin, tuneAt: 0, answersAt: 12, canHold: true } },
  cellist: { solo: { play: cello, tuneAt: -12, answersAt: 0, canHold: true } },
  accordionist: { chords: { kind: "keys", play: accordion } },
  zither_player: { solo: { play: zither, tuneAt: 0, answersAt: 12, canHold: false } },
  flutist: { solo: { play: bambooFlute, tuneAt: 0, answersAt: 12, canHold: true } },
};

export interface Ensemble {
  players: readonly Skills[];
  bass: Play | undefined;
  drums: Drums | undefined;
  pad: typeof pad | undefined;
  soloists: readonly Soloist[];
}

/** Shares the parts of a song between the people on stage. */
export function gather(lineUp: LineUpKey): Ensemble {
  const players = LINE_UPS[lineUp].map(({ musician }): Skills => SKILLS[musician]);
  // Without a bassist, somebody with two hands plays the bass with one of them.
  const bassist = players.find(({ bass, chords }) => bass && !chords) ?? players.find(({ bass }) => bass);
  return {
    players,
    bass: bassist?.bass,
    drums: players.find(({ drums }) => drums)?.drums,
    pad: players.find((player) => player.pad)?.pad,
    soloists: players.flatMap(({ solo }) => solo ?? []),
  };
}

/** Who plays the pattern of a style, and who fills in behind them. Nobody does two things at once. */
export function accompanistsOf({ players }: Ensemble, prefers: Accompanist["kind"], busy: Soloist | null): Accompanist[] {
  const free = players.flatMap(({ chords, solo }) => (chords && (!solo || solo !== busy) ? chords : []));
  return [...free].sort((one, other) => Number(other.kind === prefers) - Number(one.kind === prefers));
}
