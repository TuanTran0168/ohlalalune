"use client";

import { type FormEvent, useState } from "react";

import { house, type PlannedEvening, type Recording } from "@/api/staff";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import type { SceneryKey } from "@/stage/sceneries/names";
import type { StageLook } from "@/stage/stageLook";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { type ChosenSong, toDraftSong } from "./chosenSong";
import { MusicLinks } from "./MusicLinks";
import { CaptionField, SceneryChoice, SongPicker, SongSlip } from "./SongFields";
import { lookIn, StageLookFields } from "./StageLookFields";
import { useChange, useFresh } from "./useHouse";

const words = houseText.composer;
const REFRESH_EVERY = 10_000;
const MAXIMUM_SONGS = 20;
export const LONGEST_TITLE = 120;

/** What has been written so far. The office keeps it while other tabs are open. */
export interface EveningDraft {
  title: string;
  sceneryKeys: SceneryKey[];
  look: StageLook;
  openingCaption: string;
  closingCaption: string;
  songs: ChosenSong[];
  encore: ChosenSong | null;
}

export const EMPTY_EVENING: EveningDraft = {
  title: "",
  sceneryKeys: ["velvet_room"],
  look: {},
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
        {programmes.answer && composed.length === 0 && <p className="empty">{words.none}</p>}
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
  const { closingCaption, encore, look, openingCaption, sceneryKeys, songs, title } = draft;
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
        ...lookIn(look),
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
      <SceneryChoice legend={words.sceneries} chosen={sceneryKeys} onChange={(keys) => edit({ sceneryKeys: keys })} />
      <StageLookFields look={look} sceneryKeys={sceneryKeys} onChange={(chosen) => edit({ look: chosen })} />
      <CaptionField label={words.opening} value={openingCaption} onChange={(caption) => edit({ openingCaption: caption })} />

      <h3>{words.songs}</h3>
      <ol className="runningOrder">
        {songs.map((song, index) => (
          <SongSlip
            key={song.key}
            song={song}
            place={{ isFirst: index === 0, isLast: index === songs.length - 1, onMove: (by) => move(index, by) }}
            onChange={(changes) => replace(song.key, changes)}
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
      {songs.length < MAXIMUM_SONGS && (
        <MusicLinks space={MAXIMUM_SONGS - songs.length} onAdd={(added) => setSongs([...songs, ...added])} />
      )}

      <h3>{words.encore}</h3>
      <p className="quietWords">{words.encoreHint}</p>
      {encore ? (
        <ol className="runningOrder" aria-label={words.encore}>
          <SongSlip
            song={encore}
            place={{ isFirst: true, isLast: true, onMove: () => {} }}
            onChange={(changes) => edit({ encore: { ...encore, ...changes } })}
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
