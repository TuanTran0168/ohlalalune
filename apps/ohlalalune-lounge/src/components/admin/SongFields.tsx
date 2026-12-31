"use client";

import { GENRES } from "@ohlalalune/contracts";
import { useState } from "react";

import type { ArrangementKey, GenreKey, Mood, Recording } from "@/api/staff";
import { SceneryPicture } from "@/components/common/SceneryPicture";
import { nameOfScenery, SCENERY_KEYS, type SceneryKey } from "@/stage/sceneries";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { ARRANGEMENT_KEYS, type ChosenSong, chosenSong, HOUSE_SONG_LENGTHS } from "./chosenSong";
import { HOUSE_ACCENT } from "./PlacePicture";

const words = houseText.composer;
const LONGEST_CAPTION = 160;
const MOODS = Object.keys(words.moods) as Mood[];

/** The places are chosen by looking at them. */
export function SceneryChoice({
  chosen,
  legend,
  onChange,
}: {
  legend: string;
  chosen: SceneryKey[];
  onChange(keys: SceneryKey[]): void;
}) {
  const toggle = (key: SceneryKey) => onChange(chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key]);
  return (
    <fieldset className="sceneryChoice">
      <legend>{legend}</legend>
      {SCENERY_KEYS.map((key) => (
        <label key={key}>
          <input type="checkbox" checked={chosen.includes(key)} onChange={() => toggle(key)} />
          <SceneryPicture sceneryKey={key} accentColor={HOUSE_ACCENT} />
          <span>{nameOfScenery(key)}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function CaptionField({ label, onChange, value }: { label: string; value: string; onChange(value: string): void }) {
  return (
    <label className="field">
      {label}
      <input maxLength={LONGEST_CAPTION} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

interface SongPickerProps {
  label: string;
  action: string;
  recordings: Recording[];
  /** Songs of the house band that cannot be chosen again. */
  isTaken?: (arrangementKey: ArrangementKey) => boolean;
  onPick(song: ChosenSong): void;
}

export function SongPicker({ action, isTaken = () => false, label, onPick, recordings }: SongPickerProps) {
  const [choice, setChoice] = useState("");
  const add = () => {
    const song = chosenSong(choice, recordings);
    if (song) onPick(song);
    setChoice("");
  };
  return (
    <div className="songPicker">
      <label className="field">
        {label}
        <select value={choice} onChange={(event) => setChoice(event.target.value)}>
          <option value="" disabled>
            {words.pick}
          </option>
          {recordings.length > 0 && (
            <optgroup label={words.uploaded}>
              {recordings.map((recording) => (
                <option key={recording.recordingId} value={recording.recordingId}>
                  {recording.title}, {recording.artist}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label={words.houseBand}>
            {ARRANGEMENT_KEYS.filter((key) => !isTaken(key)).map((key) => (
              <option key={key} value={key}>
                {words.arrangements[key]}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <button className="button" type="button" disabled={!choice} onClick={add}>
        {action}
      </button>
    </div>
  );
}

interface SongSlipProps {
  song: ChosenSong;
  /** Missing where the Director decides the order. */
  place?: { isFirst: boolean; isLast: boolean; onMove(by: number): void };
  onChange(changes: Partial<ChosenSong>): void;
  onRemove(): void;
}

export function SongSlip({ onChange, onRemove, place, song }: SongSlipProps) {
  const isShown = song.stagings.length > 0;
  // A guest may turn from a framed video to the singer at any moment.
  const isSung = song.stagingMode !== "blended_video";
  const fields = (
    <>
      <div className="fields">
        <Choice label={words.mood} options={words.moods} keys={MOODS} value={song.mood} onChange={(mood) => onChange({ mood })} />
        <label className="field">
          {words.genre}
          <select
            value={song.genreKey ?? ""}
            onChange={(event) => onChange({ genreKey: (event.target.value || undefined) as GenreKey | undefined })}
          >
            <option value="">{words.noGenre}</option>
            {GENRES.map(({ key, name }) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {song.arrangementKey && (
          <>
            <Choice
              label={words.tempo}
              options={words.tempos}
              keys={["slower", "asWritten", "faster"]}
              value={song.tempo ?? "asWritten"}
              onChange={(tempo) => onChange({ tempo: tempo === "asWritten" ? undefined : tempo })}
            />
            <label className="field">
              {words.length}
              <select
                value={song.durationMilliseconds}
                onChange={(event) => onChange({ durationMilliseconds: Number(event.target.value) })}
              >
                {[...new Set([...HOUSE_SONG_LENGTHS, song.durationMilliseconds])].map((length) => (
                  <option key={length} value={length}>
                    {formatLength(length)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {isShown && (
          <Choice
            label={words.staging}
            options={words.stagings}
            keys={song.stagings}
            value={song.stagingMode ?? "big_screen"}
            onChange={(stagingMode) => onChange({ stagingMode })}
          />
        )}
        {isSung && (
          <Choice
            label={words.singer}
            options={words.singers}
            keys={["woman", "man"]}
            value={song.singer ?? "woman"}
            onChange={(singer) => onChange({ singer })}
          />
        )}
      </div>
      {!place?.isLast && (
        <CaptionField
          label={words.captionAfter}
          value={song.captionAfter ?? ""}
          onChange={(captionAfter) => onChange({ captionAfter })}
        />
      )}
    </>
  );
  return (
    <li>
      <div className="songLine">
        <strong>{song.shownTitle}</strong>
        <span className="quietWords">{formatLength(song.durationMilliseconds)}</span>
        {place && (
          <>
            <button
              type="button"
              className="button"
              disabled={place.isFirst}
              aria-label={words.earlier(song.shownTitle)}
              onClick={() => place.onMove(-1)}
            >
              ↑
            </button>
            <button
              type="button"
              className="button"
              disabled={place.isLast}
              aria-label={words.later(song.shownTitle)}
              onClick={() => place.onMove(1)}
            >
              ↓
            </button>
          </>
        )}
        <button type="button" className="button grave" aria-label={words.takeOut(song.shownTitle)} onClick={onRemove}>
          {words.takeOutShort}
        </button>
      </div>
      {place ? (
        fields
      ) : (
        <details>
          <summary>{words.staged}</summary>
          {fields}
        </details>
      )}
    </li>
  );
}

interface ChoiceProps<Key extends string> {
  label: string;
  keys: Key[];
  options: Record<Key, string>;
  value: Key;
  onChange(value: Key): void;
}

function Choice<Key extends string>({ keys, label, onChange, options, value }: ChoiceProps<Key>) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as Key)}>
        {keys.map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </label>
  );
}
