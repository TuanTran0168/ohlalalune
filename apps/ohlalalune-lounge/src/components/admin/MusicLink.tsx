"use client";

import { useEffect, useRef, useState } from "react";

import type { LinkedTrack } from "@/api/director";
import { house } from "@/api/staff";
import { Elsewhere, nameOfProvider } from "@/components/common/Elsewhere";
import { TrackPreview } from "@/playback/trackPreview";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { type ChosenSong, chosenLink, sourceKeyOf, sourceOfLink } from "./chosenSong";
import { explainToStaff } from "./useHouse";

const words = houseText.composer.link;
const LONGEST_LINK = 500;
const LONGEST_NAME = 120;
/** The Director refuses anything outside. */
const SHORTEST_MILLISECONDS = 10_000;
const LONGEST_MILLISECONDS = 20 * 60_000;

interface MusicLinkProps {
  /** Songs that cannot be chosen again. */
  isTaken?: (sourceKey: string) => boolean;
  onPick(song: ChosenSong): void;
}

/** The Director says what a link leads to, and the player whether it plays here. */
export function MusicLink({ isTaken = () => false, onPick }: MusicLinkProps) {
  const [link, setLink] = useState("");
  const [track, setTrack] = useState<LinkedTrack | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const write = (written: string) => {
    setLink(written);
    setTrack(null);
    setProblem(null);
  };
  const lookUp = async () => {
    if (isBusy || !link.trim()) return;
    write(link);
    setIsBusy(true);
    try {
      setTrack(await house.lookUpLink(link));
    } catch (error) {
      setProblem(explainToStaff(error));
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <div className="musicLink">
      <div className="linkToLookUp">
        <label className="field">
          {words.link}
          <input
            inputMode="url"
            autoComplete="off"
            maxLength={LONGEST_LINK}
            placeholder={words.example}
            readOnly={isBusy}
            value={link}
            onChange={(event) => write(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              // It would send the whole programme.
              event.preventDefault();
              void lookUp();
            }}
          />
        </label>
        <button className="button" type="button" disabled={isBusy || !link.trim()} onClick={() => void lookUp()}>
          {isBusy ? words.lookingUp : words.lookUp}
        </button>
      </div>
      <p className="quietWords">{words.hint}</p>
      {problem && <p role="alert">{problem}</p>}
      {track && <Answer track={track} isTaken={isTaken} onPick={(song) => (onPick(song), write(""))} />}
    </div>
  );
}

function Answer({ isTaken, onPick, track }: Required<MusicLinkProps> & { track: LinkedTrack }) {
  const { isPlayable, provider, trackId } = track;
  if (!isPlayable || !trackId) {
    return (
      <>
        <strong>{[track.title, track.artist].filter(Boolean).join(" · ")}</strong>
        <Elsewhere track={track} />
      </>
    );
  }
  if (isTaken(sourceKeyOf(sourceOfLink(provider, trackId)) ?? "")) return <p role="alert">{words.taken}</p>;
  return <Trial key={`${provider} ${trackId}`} track={{ ...track, trackId }} onPick={onPick} />;
}

interface TrialProps {
  track: LinkedTrack & { trackId: string };
  onPick(song: ChosenSong): void;
}

/** A song that does not play here would leave the whole room waiting. */
function Trial({ onPick, track }: TrialProps) {
  const { provider, trackId } = track;
  const holder = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(shortened(track.title));
  const [artist, setArtist] = useState(shortened(track.artist ?? ""));
  const [length, setLength] = useState(0);
  const [isRefused, setIsRefused] = useState(false);
  useEffect(() => {
    if (!holder.current) return;
    const preview = new TrackPreview(holder.current, provider, trackId, {
      onFacts: (told) => {
        setLength(told.durationMilliseconds);
        // What the Director knew, or somebody typed, stays.
        setTitle((known) => known || shortened(told.title));
        setArtist((known) => known || shortened(told.artist));
      },
      onRefused: () => setIsRefused(true),
    });
    return () => preview.dispose();
  }, [provider, trackId]);
  const isGoodLength = length >= SHORTEST_MILLISECONDS && length <= LONGEST_MILLISECONDS;
  return (
    <>
      <div className="linkTrial" ref={holder} />
      {isRefused && <p role="alert">{words.refused}</p>}
      {length === 0 && !isRefused && <p role="status">{words.waiting(nameOfProvider(provider))}</p>}
      {length > 0 && !isGoodLength && <p role="alert">{words.badLength}</p>}
      {isGoodLength && !isRefused && (
        <>
          <div className="fields">
            <label className="field">
              {words.title}
              <input maxLength={LONGEST_NAME} value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="field">
              {words.artist}
              <input
                maxLength={LONGEST_NAME}
                placeholder={words.artistHint}
                value={artist}
                onChange={(event) => setArtist(event.target.value)}
              />
            </label>
          </div>
          <button
            className="button"
            type="button"
            disabled={!title.trim() || !artist.trim()}
            onClick={() => onPick(chosenLink(sourceOfLink(provider, trackId), { title, artist, durationMilliseconds: length }))}
          >
            {words.add(formatLength(length))}
          </button>
        </>
      )}
    </>
  );
}

const shortened = (name: string): string => name.slice(0, LONGEST_NAME);
