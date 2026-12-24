"use client";

import { type FormEvent, useState } from "react";

import {
  type ArrangementKey,
  type DraftSong,
  house,
  type Mood,
  type PlannedEvening,
  type Recording,
  type StagingMode,
} from "@/api/staff";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SceneryPicture } from "@/components/SceneryPicture";
import { nameOfScenery, SCENERY_KEYS, type SceneryKey } from "@/sceneries";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { useChange, useFresh } from "./useHouse";

const words = houseText.composer;
const REFRESH_EVERY = 10_000;
const HOUSE_SONG_MILLISECONDS = 90_000;
const MAXIMUM_SONGS = 20;
const LONGEST_TITLE = 120;
const LONGEST_CAPTION = 160;
const PICTURE_ACCENT = "#ffb56b";
const ARRANGEMENT_KEYS = Object.keys(words.arrangements) as ArrangementKey[];
const MOODS = Object.keys(words.moods) as Mood[];
const VIDEO_STAGINGS = Object.keys(words.stagings) as StagingMode[];

export interface ChosenSong extends DraftSong {
  /** The same recording may be performed twice. */
  key: string;
  shownTitle: string;
  durationMilliseconds: number;
  isVideo: boolean;
}

/** What has been written so far. The office keeps it while other tabs are open. */
export interface EveningDraft {
  title: string;
  sceneryKeys: SceneryKey[];
  openingCaption: string;
  closingCaption: string;
  songs: ChosenSong[];
  encore: ChosenSong | null;
}

export const EMPTY_EVENING: EveningDraft = {
  title: "",
  sceneryKeys: ["velvet_room"],
  openingCaption: "",
  closingCaption: "",
  songs: [],
  encore: null,
};

interface DraftProps {
  draft: EveningDraft;
  onDraft(draft: EveningDraft): void;
}

/** Puts an evening together. What happens between the songs is the Director's work. */
export function Composer({ draft, onDraft, onSignedOut }: DraftProps & { onSignedOut(): void }) {
  const programmes = useFresh(house.listProgrammes, REFRESH_EVERY, onSignedOut);
  const recordings = useFresh(house.listRecordings, REFRESH_EVERY, onSignedOut);
  const composed = programmes.answer?.programmes.filter((programme) => programme.isComposed) ?? [];
  return (
    <div className="desk composer">
      <EveningForm
        draft={draft}
        onDraft={onDraft}
        recordings={recordings.answer?.recordings.filter((recording) => recording.status === "ready") ?? []}
        onChanged={programmes.refresh}
        onSignedOut={onSignedOut}
      />
      <section aria-labelledby="composed">
        <h2 id="composed">{words.composed}</h2>
        {(programmes.isUnavailable || recordings.isUnavailable) && <p role="alert">{houseText.unavailable}</p>}
        {programmes.answer && composed.length === 0 && <p>{words.none}</p>}
        {composed.map((programme) => (
          <ComposedSlip
            key={programme.programmeKey}
            programme={programme}
            onChanged={programmes.refresh}
            onSignedOut={onSignedOut}
          />
        ))}
      </section>
    </div>
  );
}

interface ChangeProps {
  onChanged(): Promise<void>;
  onSignedOut(): void;
}

function ComposedSlip({ onChanged, onSignedOut, programme }: ChangeProps & { programme: PlannedEvening }) {
  const { change, problem } = useChange(onSignedOut);
  const remove = () =>
    void change(async () => {
      await house.removeProgramme(programme.programmeKey);
      await onChanged();
    });
  return (
    <article className="slip" aria-label={programme.title}>
      <h3>{programme.title}</h3>
      <p className="quietWords">
        {programme.songTitles.join(" · ")}
        <br />
        {formatLength(programme.durationMilliseconds)}
      </p>
      {problem && <p role="alert">{problem}</p>}
      <ConfirmButton className="button grave" question={words.confirmRemove} onConfirm={remove}>
        {words.remove}
      </ConfirmButton>
    </article>
  );
}

function EveningForm({
  draft,
  onChanged,
  onDraft,
  onSignedOut,
  recordings,
}: ChangeProps & DraftProps & { recordings: Recording[] }) {
  const { closingCaption, encore, openingCaption, sceneryKeys, songs, title } = draft;
  const edit = (changes: Partial<EveningDraft>) => onDraft({ ...draft, ...changes });
  const setSongs = (changed: ChosenSong[]) => edit({ songs: changed });
  const [isDone, setIsDone] = useState(false);
  const { change, isBusy, problem } = useChange(onSignedOut);

  const replace = (key: string, changes: Partial<ChosenSong>) =>
    setSongs(songs.map((song) => (song.key === key ? { ...song, ...changes } : song)));
  const move = (index: number, by: number) => {
    const moved = [...songs];
    const [song] = moved.splice(index, 1);
    if (song) moved.splice(index + by, 0, song);
    setSongs(moved);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setIsDone(false);
    void change(async () => {
      await house.composeProgramme({
        title,
        sceneryKeys,
        openingCaption,
        closingCaption,
        songs: songs.map(toDraftSong),
        ...(encore && { encore: toDraftSong(encore) }),
      });
      onDraft(EMPTY_EVENING);
      setIsDone(true);
      await onChanged();
    });
  };
  const total = songs.reduce((sum, song) => sum + song.durationMilliseconds, 0);
  return (
    <form className="slip evening" onSubmit={submit}>
      <h2>{words.title}</h2>
      <label className="field">
        {words.name}
        <input required maxLength={LONGEST_TITLE} value={title} onChange={(event) => edit({ title: event.target.value })} />
      </label>
      <SceneryChoice chosen={sceneryKeys} onChange={(keys) => edit({ sceneryKeys: keys })} />
      <CaptionField label={words.opening} value={openingCaption} onChange={(caption) => edit({ openingCaption: caption })} />

      <h3>{words.songs}</h3>
      <ol className="runningOrder">
        {songs.map((song, index) => (
          <SongSlip
            key={song.key}
            song={song}
            isFirst={index === 0}
            isLast={index === songs.length - 1}
            onChange={(changes) => replace(song.key, changes)}
            onMove={(by) => move(index, by)}
            onRemove={() => setSongs(songs.filter(({ key }) => key !== song.key))}
          />
        ))}
      </ol>
      {songs.length === 0 && <p className="quietWords">{words.noSongs}</p>}
      {songs.length < MAXIMUM_SONGS && (
        <SongPicker
          label={words.add}
          action={words.addChosen}
          recordings={recordings}
          onPick={(song) => setSongs([...songs, song])}
        />
      )}

      <h3>{words.encore}</h3>
      <p className="quietWords">{words.encoreHint}</p>
      {encore ? (
        <ol className="runningOrder" aria-label={words.encore}>
          <SongSlip
            song={encore}
            isFirst
            isLast
            onChange={(changes) => edit({ encore: { ...encore, ...changes } })}
            onMove={() => {}}
            onRemove={() => edit({ encore: null })}
          />
        </ol>
      ) : (
        <SongPicker
          label={words.addEncore}
          action={words.setAside}
          recordings={recordings}
          onPick={(song) => edit({ encore: song })}
        />
      )}

      <CaptionField label={words.closing} value={closingCaption} onChange={(caption) => edit({ closingCaption: caption })} />
      {problem && <p role="alert">{problem}</p>}
      {isDone && !problem && <p role="status">{words.done}</p>}
      <button className="button primary" type="submit" disabled={isBusy || songs.length === 0 || sceneryKeys.length === 0}>
        {songs.length === 0 ? words.submit : words.submitWith(songs.length, formatLength(total))}
      </button>
    </form>
  );
}

const toDraftSong = (song: ChosenSong): DraftSong => ({
  mood: song.mood,
  ...(song.recordingId
    ? { recordingId: song.recordingId }
    : { arrangementKey: song.arrangementKey, title: song.title, artist: song.artist }),
  ...(song.singer && { singer: song.singer }),
  ...(song.stagingMode && { stagingMode: song.stagingMode }),
  ...(song.captionAfter && { captionAfter: song.captionAfter }),
});

/** The places are chosen by looking at them. */
function SceneryChoice({ chosen, onChange }: { chosen: SceneryKey[]; onChange(keys: SceneryKey[]): void }) {
  const toggle = (key: SceneryKey) => onChange(chosen.includes(key) ? chosen.filter((other) => other !== key) : [...chosen, key]);
  return (
    <fieldset className="sceneryChoice">
      <legend>{words.sceneries}</legend>
      {SCENERY_KEYS.map((key) => (
        <label key={key}>
          <input type="checkbox" checked={chosen.includes(key)} onChange={() => toggle(key)} />
          <SceneryPicture sceneryKey={key} accentColor={PICTURE_ACCENT} />
          <span>{nameOfScenery(key)}</span>
        </label>
      ))}
    </fieldset>
  );
}

function CaptionField({ label, onChange, value }: { label: string; value: string; onChange(value: string): void }) {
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
  onPick(song: ChosenSong): void;
}

function SongPicker({ action, label, onPick, recordings }: SongPickerProps) {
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
            {ARRANGEMENT_KEYS.map((key) => (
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

function chosenSong(choice: string, recordings: Recording[]): ChosenSong | null {
  const key = crypto.randomUUID();
  const recording = recordings.find(({ recordingId }) => recordingId === choice);
  if (recording) {
    const isVideo = recording.kind === "video";
    return {
      key,
      recordingId: recording.recordingId,
      shownTitle: recording.title,
      durationMilliseconds: recording.durationMilliseconds ?? 0,
      isVideo,
      mood: "warm",
      ...(isVideo && { stagingMode: "big_screen" }),
    };
  }
  const arrangementKey = ARRANGEMENT_KEYS.find((candidate) => candidate === choice);
  if (!arrangementKey) return null;
  const title = words.arrangements[arrangementKey];
  return {
    key,
    arrangementKey,
    title,
    artist: words.houseBand,
    shownTitle: title,
    durationMilliseconds: HOUSE_SONG_MILLISECONDS,
    isVideo: false,
    mood: "warm",
  };
}

interface SongSlipProps {
  song: ChosenSong;
  isFirst: boolean;
  isLast: boolean;
  onChange(changes: Partial<ChosenSong>): void;
  onMove(by: number): void;
  onRemove(): void;
}

function SongSlip({ isFirst, isLast, onChange, onMove, onRemove, song }: SongSlipProps) {
  const isSung = !song.isVideo || song.stagingMode === "singer_beside_screen";
  return (
    <li>
      <div className="songLine">
        <strong>{song.shownTitle}</strong>
        <span className="quietWords">{formatLength(song.durationMilliseconds)}</span>
        <button
          type="button"
          className="button"
          disabled={isFirst}
          aria-label={words.earlier(song.shownTitle)}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="button"
          disabled={isLast}
          aria-label={words.later(song.shownTitle)}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
        <button type="button" className="button grave" aria-label={words.takeOut(song.shownTitle)} onClick={onRemove}>
          {words.takeOutShort}
        </button>
      </div>
      <div className="fields">
        <Choice label={words.mood} options={words.moods} keys={MOODS} value={song.mood} onChange={(mood) => onChange({ mood })} />
        {song.isVideo && (
          <Choice
            label={words.staging}
            options={words.stagings}
            keys={VIDEO_STAGINGS}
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
      {!isLast && (
        <CaptionField
          label={words.captionAfter}
          value={song.captionAfter ?? ""}
          onChange={(captionAfter) => onChange({ captionAfter })}
        />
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
