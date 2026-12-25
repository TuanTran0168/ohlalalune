"use client";

import { type FormEvent, useState } from "react";

import { house, type PlannedEvening } from "@/api/staff";
import { toLocalInput } from "@/text/format";
import { houseText } from "@/text/house";

import { PlacePicture } from "./PlacePicture";
import { SaleFields, USUAL_TERMS } from "./SaleFields";
import { useChange } from "./useHouse";

const words = houseText.schedule;
const MINUTE = 60_000;
const USUAL_NOTICE = 60 * MINUTE;

interface ScheduleFormProps {
  programmes: PlannedEvening[];
  acceptsCards: boolean;
  onChanged(): Promise<void>;
  onSignedOut(): void;
}

export function ScheduleForm({ acceptsCards, onChanged, onSignedOut, programmes }: ScheduleFormProps) {
  const [programmeKey, setProgrammeKey] = useState("");
  const [startsAt, setStartsAt] = useState(() => toLocalInput(Date.now() + USUAL_NOTICE));
  const [isSelling, setIsSelling] = useState(true);
  const [terms, setTerms] = useState(USUAL_TERMS);
  const [isDone, setIsDone] = useState(false);
  const { change, isBusy, problem } = useChange(onSignedOut);
  const programme = programmes.find((candidate) => candidate.programmeKey === programmeKey) ?? programmes[0];
  if (!programme) return null;
  const [sceneryKey] = programme.sceneryKeys;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setIsDone(false);
    void change(async () => {
      const sale = isSelling && programme.canSellTickets ? terms : undefined;
      await house.schedule(programme.programmeKey, new Date(startsAt).getTime(), sale);
      await onChanged();
      setIsDone(true);
    });
  };
  return (
    <form className="slip" onSubmit={submit}>
      <h2>{words.title}</h2>
      <label className="field">
        {words.programme}
        <select value={programme.programmeKey} onChange={(event) => setProgrammeKey(event.target.value)}>
          {programmes.map((candidate) => (
            <option key={candidate.programmeKey} value={candidate.programmeKey}>
              {candidate.title}
            </option>
          ))}
        </select>
      </label>
      {sceneryKey && <PlacePicture sceneryKey={sceneryKey} atMilliseconds={new Date(startsAt).getTime() || undefined} />}
      <p className="quietWords">
        {programme.songTitles.join(" · ")}
        <br />
        {words.duration(Math.round(programme.durationMilliseconds / MINUTE))}
      </p>
      <label className="field">
        {words.startsAt}
        <input type="datetime-local" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
      </label>
      {programme.canSellTickets ? (
        <label className="check">
          <input type="checkbox" checked={isSelling} onChange={(event) => setIsSelling(event.target.checked)} />
          {words.isSelling}
        </label>
      ) : (
        <p>{words.notSellable}</p>
      )}
      {isSelling && programme.canSellTickets && (
        <div className="fields">
          <SaleFields acceptsCards={acceptsCards} terms={terms} onChange={setTerms} />
        </div>
      )}
      {problem && <p role="alert">{problem}</p>}
      {isDone && !problem && <p role="status">{words.done}</p>}
      <button className="button primary" type="submit" disabled={isBusy}>
        {words.submit}
      </button>
    </form>
  );
}
