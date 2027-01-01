import { MUSIC_PROVIDERS } from "@ohlalalune/contracts";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { type AskedSong, director, type LinkedTrack } from "@/api/director";
import { TrackPreview } from "@/playback/trackPreview";
import { explain, formatLength } from "@/text/format";
import { text } from "@/text/vi";

import { SongChoice } from "./GuestSongsPanel";

const words = text.guestSongs;
const LONGEST_LINK = 500;
const ELSEWHERE = "https://www.youtube.com/results?";

interface GuestLinkProps {
  showId: string;
  canAsk: boolean;
  onAsk(song: AskedSong): void;
}

/** The Director says what a link leads to, and the player whether it plays here. */
export function GuestLink({ canAsk, onAsk, showId }: GuestLinkProps) {
  const [link, setLink] = useState("");
  const [found, setFound] = useState<{ link: string; track: LinkedTrack } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const answer = useRef<HTMLElement>(null);
  // On a phone the answer comes below what can be seen.
  useEffect(() => {
    if (found) answer.current?.scrollIntoView({ block: "start" });
  }, [found]);
  const lookUp = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    setProblem(null);
    setFound(null);
    try {
      setFound({ link, track: await director.lookUpLink(showId, link) });
    } catch (error) {
      setProblem(explain(error));
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <>
      <form onSubmit={(event) => void lookUp(event)}>
        <label className="field">
          {words.link}
          <input
            required
            inputMode="url"
            autoComplete="off"
            maxLength={LONGEST_LINK}
            placeholder={words.linkExample}
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <button type="submit" disabled={isBusy || !link.trim()}>
          {isBusy ? words.lookingUp : words.lookUp}
        </button>
      </form>
      <p>{words.linkHint}</p>
      {problem && <p role="alert">{problem}</p>}
      {found && (
        <article className="linkedTrack" ref={answer}>
          <h3>{found.track.title}</h3>
          <small>{[found.track.artist, words.from(nameOf(found.track.provider))].filter(Boolean).join(" · ")}</small>
          {found.track.similar.length > 0 && (
            <section>
              <h4>{words.similar}</h4>
              <SongChoice songs={found.track.similar} canAsk={canAsk} onAsk={(performanceId) => onAsk({ performanceId })} />
            </section>
          )}
          {found.track.isPlayable && found.track.trackId ? (
            <Trial
              key={found.track.trackId}
              provider={found.track.provider}
              trackId={found.track.trackId}
              canAsk={canAsk}
              onAsk={(durationMilliseconds) => onAsk({ link: found.link, durationMilliseconds })}
            />
          ) : (
            <Elsewhere track={found.track} />
          )}
        </article>
      )}
    </>
  );
}

const nameOf = (provider: string): string => MUSIC_PROVIDERS.find(({ key }) => key === provider)?.name ?? provider;

interface TrialProps {
  provider: string;
  trackId: string;
  canAsk: boolean;
  onAsk(durationMilliseconds: number): void;
}

/** A song that does not play here would leave the whole room waiting. */
function Trial({ canAsk, onAsk, provider, trackId }: TrialProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [isRefused, setIsRefused] = useState(false);
  useEffect(() => {
    if (!holder.current) return;
    const preview = new TrackPreview(holder.current, provider, trackId, {
      onFacts: ({ durationMilliseconds }) => setDuration(durationMilliseconds),
      onRefused: () => setIsRefused(true),
    });
    return () => preview.dispose();
  }, [provider, trackId]);
  if (isRefused) return <p role="alert">{words.refused}</p>;
  return (
    <>
      <div className="trackTrial" ref={holder} />
      {duration > 0 ? (
        <button type="button" disabled={!canAsk} onClick={() => onAsk(duration)}>
          {words.askLink(formatLength(duration))}
        </button>
      ) : (
        <p role="status">{words.measuring}</p>
      )}
    </>
  );
}

/** A place that does not let a room listen together still tells which song it is. */
function Elsewhere({ track }: { track: LinkedTrack }) {
  const reasons: Record<string, unknown> = words.notPlayable;
  const reason = reasons[track.provider];
  const search = new URLSearchParams({ search_query: [track.title, track.artist].filter(Boolean).join(" ") });
  return (
    <>
      <p>{typeof reason === "string" ? reason : words.notPlayable.other(nameOf(track.provider))}</p>
      <a href={`${ELSEWHERE}${search}`} target="_blank" rel="noopener noreferrer">
        {words.searchElsewhere}
      </a>
      <p>{words.thenPaste}</p>
    </>
  );
}
