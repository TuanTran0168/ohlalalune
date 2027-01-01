"use client";

import { useEffect, useRef, useState } from "react";

import { RefusedError } from "@/api/call";
import { house } from "@/api/staff";
import { Elsewhere, nameOfProvider } from "@/components/common/Elsewhere";
import type { TrackFacts } from "@/playback/trackPreview";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import type { ChosenSong } from "./chosenSong";
import { LinkTrial } from "./LinkTrial";
import { type LinkStatus, type PastedLink, pastedLink, readLinks, songOf, statusesOf } from "./pastedLinks";
import { explainToStaff } from "./useHouse";

const words = houseText.composer.link;
const LONGEST_TEXT = 20_000;
const LONGEST_NAME = 120;
const MOST_LINES_SHOWN = 8;
/** Asking once more brings the same answer. */
const FINAL_ANSWERS = ["unknown_link", "track_not_found"];

interface MusicLinksProps {
  /** How many songs there is still room for. */
  space: number;
  /** Songs that cannot be chosen again. */
  isTaken?: (sourceKey: string) => boolean;
  onAdd(songs: ChosenSong[]): void;
}

/** The Director says what each link leads to, and one player after the other whether it plays here. */
export function MusicLinks({ isTaken = () => false, onAdd, space }: MusicLinksProps) {
  const [pasted, setPasted] = useState("");
  const [links, setLinks] = useState<PastedLink[]>([]);
  const [leftOut, setLeftOut] = useState(0);
  const [listenedTo, setListenedTo] = useState<string | null>(null);
  // Answers for links that were replaced meanwhile are of no use.
  const asked = useRef(0);
  useEffect(() => () => void (asked.current += 1), []);

  const change = (link: string, changes: Partial<PastedLink> | ((known: PastedLink) => Partial<PastedLink>)) =>
    setLinks((known) =>
      known.map((other) =>
        other.link === link ? { ...other, ...(typeof changes === "function" ? changes(other) : changes) } : other,
      ),
    );
  const ask = async (wanted: string[]) => {
    const turn = asked.current;
    // One after the other: the Director limits how often the staff may ask.
    for (const link of wanted) {
      try {
        const track = await house.lookUpLink(link);
        if (turn !== asked.current) return;
        change(link, { track, title: shortened(track.title), artist: shortened(track.artist ?? "") });
      } catch (error) {
        if (turn !== asked.current) return;
        change(link, { problem: explainToStaff(error), canAskAgain: mayChange(error) });
      }
    }
  };
  const lookUp = () => {
    const found = readLinks(pasted);
    const wanted = found.slice(0, space);
    asked.current += 1;
    setLinks(wanted.map(pastedLink));
    setLeftOut(found.length - wanted.length);
    setListenedTo(null);
    void ask(wanted);
  };
  const askAgain = (link: string) => {
    change(link, { problem: undefined, canAskAgain: undefined });
    void ask([link]);
  };

  const statuses = statusesOf(links, isTaken);
  const withStatus = (wanted: LinkStatus) => links.filter((_, index) => statuses[index] === wanted);
  const trying = withStatus("trying");
  const nextToTry = trying.find(({ isSlow }) => !isSlow);
  const isLooking = nextToTry !== undefined || statuses.includes("asking");
  const only = links.length === 1 && ["ready", "unnamed", "badLength"].includes(statuses[0] ?? "") ? links[0] : undefined;
  const onPlayer = nextToTry ?? links.find(({ link, problem }) => link === listenedTo && !problem) ?? trying[0] ?? only;
  const ready = withStatus("ready");
  const songs = ready
    .slice(0, space)
    .map(songOf)
    .filter((song) => song !== null);
  const add = () => {
    onAdd(songs);
    const rest = links.filter((other) => !ready.slice(0, space).includes(other));
    setLinks(rest);
    setPasted("");
    setLeftOut(0);
    setListenedTo(null);
  };
  const learn = (link: string) => (told: TrackFacts) =>
    change(link, (known) => ({
      durationMilliseconds: told.durationMilliseconds,
      // What the Director knew, or somebody typed, stays.
      title: known.title || shortened(told.title),
      artist: known.artist || shortened(told.artist),
    }));

  const length = songs.reduce((sum, { durationMilliseconds }) => sum + durationMilliseconds, 0);
  const lines = Math.min(pasted.split("\n").length, MOST_LINES_SHOWN);
  return (
    <div
      className="musicLinks"
      onKeyDown={(event) => {
        // It would send the whole programme.
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
      }}
    >
      <div className="linksToLookUp">
        <label className="field">
          {words.link}
          <textarea
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            rows={lines}
            maxLength={LONGEST_TEXT}
            placeholder={words.example}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
          />
        </label>
        <button className="button" type="button" disabled={!pasted.trim()} onClick={lookUp}>
          {words.lookUp}
        </button>
      </div>
      <p className="quietWords">{words.hint}</p>
      {leftOut > 0 && <p role="alert">{words.leftOut(leftOut, links.length)}</p>}
      {isLooking && links.length > 1 && (
        <p role="status">{words.progress(links.length - withStatus("asking").length - trying.length, links.length)}</p>
      )}
      {onPlayer?.track?.trackId && (
        <LinkTrial
          key={onPlayer.link}
          provider={onPlayer.track.provider}
          trackId={onPlayer.track.trackId}
          onFacts={learn(onPlayer.link)}
          onRefused={() => change(onPlayer.link, { problem: words.refused })}
          onSilent={() => change(onPlayer.link, ({ durationMilliseconds }) => ({ isSlow: durationMilliseconds === 0 }))}
        />
      )}
      {links.length > 0 && (
        <ol className="pastedLinks" aria-label={words.list}>
          {links.map((pastedOne, index) => (
            <LinkRow
              key={pastedOne.link}
              pasted={pastedOne}
              status={statuses[index] ?? "asking"}
              isAlone={links.length === 1}
              canListen={!isLooking && pastedOne !== onPlayer}
              onChange={(changes) => change(pastedOne.link, changes)}
              onListen={() => setListenedTo(pastedOne.link)}
              onAskAgain={() => askAgain(pastedOne.link)}
              onRemove={() => setLinks(links.filter((other) => other !== pastedOne))}
            />
          ))}
        </ol>
      )}
      {songs.length > 0 && (
        <button className="button" type="button" disabled={isLooking} onClick={add}>
          {songs.length === 1 ? words.add(formatLength(length)) : words.addAll(songs.length, formatLength(length))}
        </button>
      )}
    </div>
  );
}

interface LinkRowProps {
  pasted: PastedLink;
  status: LinkStatus;
  isAlone: boolean;
  canListen: boolean;
  onChange(changes: Partial<PastedLink>): void;
  onListen(): void;
  onAskAgain(): void;
  onRemove(): void;
}

function LinkRow({ canListen, isAlone, onAskAgain, onChange, onListen, onRemove, pasted, status }: LinkRowProps) {
  const { artist, canAskAgain, durationMilliseconds, link, problem, title, track } = pasted;
  const isNamed = ["ready", "unnamed"].includes(status);
  const name = [title, artist].filter(Boolean).join(" · ") || link;
  return (
    <li data-status={status}>
      {isNamed ? (
        <div className="fields">
          <label className="field">
            {words.title}
            <input maxLength={LONGEST_NAME} value={title} onChange={(event) => onChange({ title: event.target.value })} />
          </label>
          <label className="field">
            {words.artist}
            <input
              maxLength={LONGEST_NAME}
              placeholder={words.artistHint}
              value={artist}
              onChange={(event) => onChange({ artist: event.target.value })}
            />
          </label>
        </div>
      ) : (
        <strong>{name}</strong>
      )}
      {status === "asking" && <p role="status">{words.lookingUp}</p>}
      {status === "trying" && track && <p role="status">{words.waiting(nameOfProvider(track.provider))}</p>}
      {status === "refused" && <p role="alert">{problem}</p>}
      {status === "taken" && <p role="alert">{words.taken}</p>}
      {status === "badLength" && <p role="alert">{words.badLength}</p>}
      {status === "elsewhere" && track && <Elsewhere track={track} />}
      {!isAlone && (
        <div className="linkActions">
          {isNamed && <span className="quietWords">{formatLength(durationMilliseconds)}</span>}
          {canListen && (isNamed || status === "trying") && (
            <button className="button" type="button" aria-label={words.listenTo(name)} onClick={onListen}>
              {words.listen}
            </button>
          )}
          <button className="button grave" type="button" aria-label={words.leaveOutOf(name)} onClick={onRemove}>
            {words.leaveOut}
          </button>
        </div>
      )}
      {canAskAgain && (
        <button className="button" type="button" onClick={onAskAgain}>
          {words.askAgain}
        </button>
      )}
    </li>
  );
}

const mayChange = (error: unknown): boolean => !(error instanceof RefusedError && FINAL_ANSWERS.includes(error.code));

const shortened = (name: string): string => name.slice(0, LONGEST_NAME);
