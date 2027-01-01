"use client";

import { GENRES } from "@ohlalalune/contracts";

import type { DayPart, GenreKey } from "@/api/staff";
import { nameOfScenery, SCENERY_KEYS, type SceneryKey } from "@/stage/sceneries/names";
import { houseText } from "@/text/house";

import type { ChosenSong } from "./chosenSong";

const words = houseText.rooms.byHour;
const HOUR = 60;
const DAY = 24 * HOUR;
/** The Director refuses shorter ones. */
const SHORTEST_PART = HOUR;
const MAXIMUM_PARTS = 8;
const LONGEST_THEME = 60;

/** Somewhere to begin: nobody wants to start with an empty day. */
const SUGGESTED_DAY: DayPart[] = [
  {
    startsAtMinute: 6 * HOUR,
    theme: words.suggested.morning,
    genreKeys: ["acoustic", "folk", "waltz"],
    sceneryKey: "cloud_garden",
  },
  {
    startsAtMinute: 13 * HOUR,
    theme: words.suggested.afternoon,
    genreKeys: ["bossa_nova", "slow_rock"],
    sceneryKey: "sunset_terrace",
  },
  { startsAtMinute: 19 * HOUR, theme: words.suggested.evening, genreKeys: ["ballad", "bolero"], sceneryKey: "moon_ring_rooftop" },
  { startsAtMinute: 23 * HOUR, theme: words.suggested.night, genreKeys: ["jazz"], sceneryKey: "jazz_cellar" },
];

const inOrder = (parts: DayPart[]) => [...parts].sort((one, other) => one.startsAtMinute - other.startsAtMinute);

function lengthOf(part: DayPart, parts: DayPart[]): number {
  const day = inOrder(parts);
  const next = day[(day.indexOf(part) + 1) % day.length] ?? part;
  return parts.length === 1 ? DAY : (next.startsAtMinute - part.startsAtMinute + DAY) % DAY;
}

const countSuitable = ({ genreKeys }: DayPart, songs: ChosenSong[]) =>
  songs.filter(({ genreKey }) => genreKey && genreKeys.includes(genreKey)).length;

/** Whether the Director can fill the day with these songs. */
export const canFollow = (parts: DayPart[], songs: ChosenSong[]): boolean =>
  parts.length > 0 && parts.every((part) => lengthOf(part, parts) >= SHORTEST_PART && countSuitable(part, songs) > 0);

/** The new part takes the second half of the longest one. */
function withOneMore(parts: DayPart[]): DayPart[] {
  const longest = inOrder(parts).reduce<DayPart | undefined>(
    (found, part) => (found && lengthOf(found, parts) >= lengthOf(part, parts) ? found : part),
    undefined,
  );
  if (!longest) return SUGGESTED_DAY;
  const startsAtMinute = (longest.startsAtMinute + Math.floor(lengthOf(longest, parts) / 2 / HOUR) * HOUR) % DAY;
  return [...parts, { ...longest, startsAtMinute, theme: words.suggested.another }];
}

const twoDigits = (value: number) => String(value).padStart(2, "0");
const toClock = (minute: number) => `${twoDigits(Math.floor(minute / HOUR))}:${twoDigits(minute % HOUR)}`;
function fromClock(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return hours * HOUR + minutes;
}

interface ByHourProps {
  isByHour: boolean;
  dayParts: DayPart[];
  songs: ChosenSong[];
  onChange(changes: { isByHour?: boolean; dayParts?: DayPart[] }): void;
}

/** The hours of a room. What was written stays when the switch is turned off. */
export function ByHour({ dayParts, isByHour, onChange, songs }: ByHourProps) {
  const turn = (isOn: boolean) => onChange({ isByHour: isOn, ...(isOn && dayParts.length === 0 && { dayParts: SUGGESTED_DAY }) });
  const edit = (part: DayPart, changes: Partial<DayPart>) =>
    onChange({ dayParts: dayParts.map((other) => (other === part ? { ...part, ...changes } : other)) });
  return (
    <div className="byHour">
      <label className="seasonSwitch">
        <input type="checkbox" role="switch" checked={isByHour} onChange={(event) => turn(event.target.checked)} />
        {words.turnOn}
      </label>
      {isByHour && (
        <>
          <p className="quietWords">{words.hint}</p>
          <ol className="dayParts">
            {/* In the order in which they were written: a line must not jump while its hour is typed. */}
            {dayParts.map((part, index) => (
              <DayPartFields
                key={index}
                part={part}
                suitable={countSuitable(part, songs)}
                isTooShort={lengthOf(part, dayParts) < SHORTEST_PART}
                onChange={(changes) => edit(part, changes)}
                onRemove={
                  dayParts.length > 1 ? () => onChange({ dayParts: dayParts.filter((other) => other !== part) }) : undefined
                }
              />
            ))}
          </ol>
          {dayParts.length < MAXIMUM_PARTS && (
            <button className="button" type="button" onClick={() => onChange({ dayParts: withOneMore(dayParts) })}>
              {words.add}
            </button>
          )}
        </>
      )}
    </div>
  );
}

interface DayPartFieldsProps {
  part: DayPart;
  suitable: number;
  isTooShort: boolean;
  onChange(changes: Partial<DayPart>): void;
  onRemove?: () => void;
}

function DayPartFields({ isTooShort, onChange, onRemove, part, suitable }: DayPartFieldsProps) {
  const { genreKeys, sceneryKey, startsAtMinute, theme } = part;
  const toggle = (key: GenreKey) =>
    onChange({ genreKeys: genreKeys.includes(key) ? genreKeys.filter((other) => other !== key) : [...genreKeys, key] });
  return (
    <li>
      <div className="fields">
        <label className="field">
          {words.from}
          <input
            type="time"
            required
            value={toClock(startsAtMinute)}
            // A time that is half typed is empty.
            onChange={(event) => event.target.value && onChange({ startsAtMinute: fromClock(event.target.value) })}
          />
        </label>
        <label className="field">
          {words.theme}
          <input required maxLength={LONGEST_THEME} value={theme} onChange={(event) => onChange({ theme: event.target.value })} />
        </label>
        <label className="field">
          {words.scenery}
          <select value={sceneryKey} onChange={(event) => onChange({ sceneryKey: event.target.value as SceneryKey })}>
            {SCENERY_KEYS.map((key) => (
              <option key={key} value={key}>
                {nameOfScenery(key)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="genres">
        <legend>{words.genres}</legend>
        {GENRES.map(({ key, name }) => (
          <label key={key}>
            <input type="checkbox" checked={genreKeys.includes(key as GenreKey)} onChange={() => toggle(key as GenreKey)} />
            {name}
          </label>
        ))}
      </fieldset>
      <div className="songLine">
        <span className="quietWords" data-problem={suitable === 0 || isTooShort}>
          {isTooShort ? words.tooClose : words.suits(suitable)}
        </span>
        {onRemove && (
          <button type="button" className="button grave" aria-label={words.remove(theme)} onClick={onRemove}>
            {words.removeShort}
          </button>
        )}
      </div>
    </li>
  );
}
