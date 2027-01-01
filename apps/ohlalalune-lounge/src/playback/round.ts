import type { LineUpKey } from "@/stage/performers/band/lineUps";
import type { SingerKey } from "@/stage/performers/singerKey";

import { type Arrangement, CHORDS, type Note } from "./arrangements";
import { accompanistsOf, type Ensemble, type Soloist } from "./ensemble";
import { sing } from "./instruments/singer";
import type { Play, Studio } from "./instruments/studio";
import { type Answer, answersTo, handoverOf, hasInterlude, leaderOf, onlyBefore, onlyFrom, secondHalfOf } from "./parts";
import { STYLES } from "./styles";
import { VOICES } from "./voices";

export const INTRO_BARS = 2;
/** Of the tune, before the singer comes in. */
const HINT_NOTES = 4;
/** How loud each part is next to the others. Measured, so that nobody drowns the singer. */
const BASS_LOUDNESS = 0.36;
const LEAD_LOUDNESS = 0.17;
const HINT_LOUDNESS = 0.14;
const ANSWER_LOUDNESS = 0.065;
const HOLD_LOUDNESS = 0.024;
const COMPANION_LOUDNESS = { first: 0.032, second: 0.045 } as const;
/** The tune from somebody who cannot hold a note, and so lets every one ring. */
const PLUCKED_TUNE = { loudness: 0.11, rings: 0.6, brightness: 3300 } as const;
const PLUCKED_HINT = { loudness: 0.06, seconds: 1.8, brightness: 3600 } as const;
const INTRO_FULLNESS = 0.8;
/** Whoever holds a note under a bar breathes before the next one. */
const HELD_SHARE_OF_BAR = 0.94;
/** A chord that is rolled, and not struck at once. */
const ROLLED_BEATS = 0.03;
const SPARKLE_BRIGHTNESS = 3200;
const COMPANION_BRIGHTNESS = 1900;

/** Above this note the bass moves down an octave. */
const HIGHEST_BASS = 47;
const OCTAVE = 12;
const FIFTH = 7;
const FLAT_FIFTH = 6;
/** Up to this note the fifth is played above it. */
const LOWEST_BASS = 40;

/** A chord that has a flat fifth would clash with a bass that plays a pure one. */
function fifthOf(root: number, upper: readonly number[]): number {
  const intervals = upper.map((midi) => (midi - root) % OCTAVE);
  return intervals.includes(FLAT_FIFTH) ? FLAT_FIFTH : FIFTH;
}

/** The same note where a bass plays it. */
function toBass(midi: number): number {
  let low = midi;
  while (low > HIGHEST_BASS) low -= OCTAVE;
  return low;
}

export interface HouseBandSong {
  arrangement: Arrangement;
  beatsPerMinute: number;
  durationMilliseconds: number;
  /** Without a singer the band plays on its own. */
  singer: SingerKey | null;
  /** Who is on stage, and so what is heard. */
  lineUp: LineUpKey;
}

export const secondsPerRound = ({ arrangement, beatsPerMinute }: Pick<HouseBandSong, "arrangement" | "beatsPerMinute">) =>
  ((arrangement.chords.length + INTRO_BARS) * arrangement.beatsPerBar * 60) / beatsPerMinute;

export interface Event {
  time: number;
  /** Goes on for long, so that somebody who comes later still hears the rest of it. */
  hasLateEntry?: boolean;
  play(time: number): void;
}

interface RoundOptions {
  song: HouseBandSong;
  ensemble: Ensemble;
  studio: Studio;
  /** How many times the tune has been played before. */
  number: number;
  /** On the clock of the audio context. */
  start: number;
  /** Hears only the singer, for the mouth on stage. */
  meter: AudioNode;
}

/** Writes one time through a tune: two bars of introduction, and then all of it. */
export class Round {
  readonly events: Event[] = [];

  private readonly beat: number;
  private readonly introBeats: number;
  private readonly secondHalf: number;
  private readonly leader: Soloist | null;
  /** The band takes the first half, and the singer rests. */
  private readonly isShared: boolean;
  private readonly answers: readonly Answer[];

  constructor(private readonly options: RoundOptions) {
    const { ensemble, number, song } = options;
    const { arrangement, beatsPerMinute, singer } = song;
    this.beat = 60 / beatsPerMinute;
    this.introBeats = INTRO_BARS * arrangement.beatsPerBar;
    this.secondHalf = secondHalfOf(arrangement);
    this.leader = leaderOf(ensemble.soloists, number);
    this.isShared = singer !== null && this.leader !== null && hasInterlude(number);
    this.answers = singer && this.leader ? answersTo(arrangement, number).filter(({ bar }) => !this.isLeading(bar)) : [];
    this.accompany();
    this.answer();
    this.introduce();
    this.playMelody();
  }

  /** Whether the soloist carries the tune in this bar, and can do nothing else. */
  private isLeading(tuneBar: number): boolean {
    return tuneBar < 0 || !this.options.song.singer || (this.isShared && tuneBar < this.secondHalf);
  }

  private at(beats: number, play: Event["play"]): void {
    this.events.push({ time: this.options.start + beats * this.beat, play });
  }

  private note(play: Play, beats: number, note: { midi: number; seconds: number; loudness: number; brightness?: number }): void {
    this.at(beats, (time) => play(this.options.studio, { time, ...note }));
  }

  private accompany(): void {
    const { beatsPerBar, chords } = this.options.song.arrangement;
    [chords[0], chords.at(-2), ...chords].forEach((name, index) => {
      if (name) this.accompanyBar(index * beatsPerBar, index - INTRO_BARS, CHORDS[name]);
    });
  }

  private accompanyBar(first: number, tuneBar: number, [root, ...upper]: readonly [number, ...number[]]): void {
    const { beat } = this;
    const { ensemble, song, studio } = this.options;
    const { bass, drums } = ensemble;
    const { beatsPerBar, style } = song.arrangement;
    const { play, prefers } = STYLES[style];
    const [accompanist, companion] = accompanistsOf(ensemble, prefers, this.isLeading(tuneBar) ? this.leader : null);
    const fullness = tuneBar < 0 ? INTRO_FULLNESS : 1;
    const isSecondHalf = tuneBar >= this.secondHalf;
    play({
      low: root - OCTAVE * (root > HIGHEST_BASS ? 1 : 0),
      fifth: root + fifthOf(root, upper) - (root > LOWEST_BASS ? OCTAVE : 0),
      tones: upper.length,
      isSecondHalf,
      bass: (beats, midi, length) => {
        if (bass) this.note(bass, first + beats, { midi, seconds: length * beat, loudness: BASS_LOUDNESS });
      },
      pluck: (beats, tone, seconds, loudness, brightness) => {
        const midi = upper[tone] ?? root;
        if (accompanist) this.note(accompanist.play, first + beats, { midi, seconds, loudness: loudness * fullness, brightness });
      },
      hit: (part, beats, loudness = 1) => {
        if (drums) this.at(first + beats, (time) => drums[part](studio, time, loudness * fullness));
      },
      hold: () => this.hold(first, tuneBar, upper),
      lowTone: (tone) => toBass(upper[tone] ?? root),
      sparkle: (tone, seconds, loudness) => {
        const midi = (upper[tone] ?? root) + OCTAVE;
        if (accompanist) this.note(accompanist.play, first, { midi, seconds, loudness, brightness: SPARKLE_BRIGHTNESS });
      },
    });
    if (!companion) return;
    const loudness = COMPANION_LOUDNESS[isSecondHalf ? "second" : "first"];
    const seconds = beatsPerBar * beat;
    upper.forEach((midi, tone) =>
      this.note(companion.play, first + tone * ROLLED_BEATS, { midi, seconds, loudness, brightness: COMPANION_BRIGHTNESS }),
    );
  }

  /** Long notes under one bar, from a keyboard and from everybody who has breath left. */
  private hold(first: number, tuneBar: number, chord: readonly number[]): void {
    const { ensemble, song, studio } = this.options;
    const { pad, soloists } = ensemble;
    const seconds = song.arrangement.beatsPerBar * this.beat;
    if (pad) this.at(first, (time) => pad(studio, time, chord, seconds));
    const isLeaderBusy = this.isLeading(tuneBar) || this.answers.some(({ bar }) => bar === tuneBar);
    const resting = soloists.filter((one) => one.canHold && !(one === this.leader && isLeaderBusy));
    resting.forEach(({ answersAt, play }, place) => {
      const tone = chord[place % chord.length];
      if (tone === undefined) return;
      this.note(play, first, { midi: tone + answersAt, seconds: seconds * HELD_SHARE_OF_BAR, loudness: HOLD_LOUDNESS });
    });
  }

  private answer(): void {
    const { leader } = this;
    if (!leader) return;
    const { chords } = this.options.song.arrangement;
    for (const { bar, beats, from, tone } of this.answers) {
      const name = chords[bar];
      const midi = name && CHORDS[name].slice(1)[tone];
      if (!midi) continue;
      const seconds = beats * this.beat;
      this.note(leader.play, this.introBeats + from, { midi: midi + leader.answersAt, seconds, loudness: ANSWER_LOUDNESS });
    }
  }

  /** Two bars hint at the tune before the singer comes in. */
  private introduce(): void {
    const hint = this.options.song.arrangement.melody.slice(0, HINT_NOTES);
    if (this.leader) this.playTune(hint, 0, HINT_LOUDNESS);
    else this.eachNote(hint, 0, (play, beats, midi) => this.note(play, beats, { ...PLUCKED_HINT, midi: midi + OCTAVE }));
  }

  private playMelody(): void {
    const { meter, song, start, studio } = this.options;
    const { arrangement, singer } = song;
    const { melody } = arrangement;
    if (!singer) {
      this.playTune(melody, this.introBeats, LEAD_LOUDNESS);
      return;
    }
    const handover = handoverOf(arrangement);
    if (this.isShared) this.playTune(onlyBefore(melody, handover), this.introBeats, LEAD_LOUDNESS);
    const sung = this.isShared ? onlyFrom(melody, handover) : melody;
    const firstNote = start + this.introBeats * this.beat;
    this.events.push({
      time: firstNote,
      hasLateEntry: true,
      play: () => sing(studio, VOICES[singer], { melody: sung, firstNote, beat: this.beat }, meter),
    });
  }

  /** The tune from the soloist, or from a piano or guitar when the band has none. */
  private playTune(notes: readonly Note[], from: number, loudness: number): void {
    const { leader } = this;
    this.eachNote(notes, from, (play, beats, midi, length) => {
      const seconds = length * this.beat;
      if (leader) this.note(leader.play, beats, { midi: midi + leader.tuneAt, seconds, loudness });
      else {
        const { brightness, loudness: plucked, rings } = PLUCKED_TUNE;
        this.note(play, beats, { midi, seconds: seconds + rings, loudness: plucked, brightness });
      }
    });
  }

  private eachNote(
    notes: readonly Note[],
    from: number,
    visit: (accompanist: Play, beats: number, midi: number, length: number) => void,
  ): void {
    const [accompanist] = accompanistsOf(this.options.ensemble, "keys", null);
    if (!accompanist) return;
    let beats = from;
    for (const { beats: length, midi } of notes) {
      if (midi !== null) visit(accompanist.play, beats, midi, length);
      beats += length;
    }
  }
}
