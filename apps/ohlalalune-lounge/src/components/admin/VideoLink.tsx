"use client";

import { useEffect, useRef, useState } from "react";

import { type TrackFacts, TrackPreview } from "@/playback/trackPreview";
import { readVideoId } from "@/playback/youtubeLink";
import { formatLength } from "@/text/format";
import { houseText } from "@/text/house";

import { type ChosenSong, chosenVideo } from "./chosenSong";

const words = houseText.composer.video;
const LONGEST_NAME = 120;
/** The Director refuses anything outside. */
const SHORTEST_MILLISECONDS = 10_000;
const LONGEST_MILLISECONDS = 20 * 60_000;

interface VideoLinkProps {
  /** Videos that cannot be chosen again. */
  isTaken?: (videoId: string) => boolean;
  onPick(song: ChosenSong): void;
}

/** A link from YouTube becomes a song, after the staff have seen that it plays here. */
export function VideoLink({ isTaken = () => false, onPick }: VideoLinkProps) {
  const [link, setLink] = useState("");
  const videoId = readVideoId(link);
  return (
    <div className="videoLink">
      <label className="field">
        {words.link}
        <input
          inputMode="url"
          placeholder={words.example}
          value={link}
          onChange={(event) => setLink(event.target.value)}
          // Enter would send the whole programme while the video is still being looked at.
          onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        />
      </label>
      <p className="quietWords">{words.hint}</p>
      {link && !videoId && <p role="alert">{words.notALink}</p>}
      {videoId && isTaken(videoId) && <p role="alert">{words.taken}</p>}
      {videoId && !isTaken(videoId) && (
        <VideoTrial
          key={videoId}
          videoId={videoId}
          onPick={(song) => {
            onPick(song);
            setLink("");
          }}
        />
      )}
    </div>
  );
}

function VideoTrial({ onPick, videoId }: { videoId: string; onPick(song: ChosenSong): void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [facts, setFacts] = useState<TrackFacts | null>(null);
  const [isRefused, setIsRefused] = useState(false);
  useEffect(() => {
    if (!holder.current) return;
    const preview = new TrackPreview(holder.current, "youtube", videoId, {
      onFacts: (told) => setFacts((known) => completed(known, shortened(told))),
      onRefused: () => setIsRefused(true),
    });
    return () => preview.dispose();
  }, [videoId]);
  const length = facts?.durationMilliseconds ?? 0;
  const isGoodLength = length >= SHORTEST_MILLISECONDS && length <= LONGEST_MILLISECONDS;
  return (
    <>
      <div className="videoTrial" ref={holder} />
      {isRefused && <p role="alert">{words.refused}</p>}
      {!facts && !isRefused && <p role="status">{words.waiting}</p>}
      {facts && !isGoodLength && <p role="alert">{words.badLength}</p>}
      {facts && isGoodLength && !isRefused && (
        <>
          <div className="fields">
            <label className="field">
              {words.title}
              <input
                maxLength={LONGEST_NAME}
                value={facts.title}
                onChange={(event) => setFacts({ ...facts, title: event.target.value })}
              />
            </label>
            <label className="field">
              {words.artist}
              <input
                maxLength={LONGEST_NAME}
                placeholder={words.artistHint}
                value={facts.artist}
                onChange={(event) => setFacts({ ...facts, artist: event.target.value })}
              />
            </label>
          </div>
          <button
            className="button"
            type="button"
            disabled={!facts.title.trim() || !facts.artist.trim()}
            onClick={() => onPick(chosenVideo(videoId, facts))}
          >
            {words.add(formatLength(length))}
          </button>
        </>
      )}
    </>
  );
}

/** The player tells whose channel it is only when the video plays. What somebody typed stays. */
const completed = (known: TrackFacts | null, told: TrackFacts): TrackFacts =>
  known ? { ...known, title: known.title || told.title, artist: known.artist || told.artist } : told;

const shortened = (facts: TrackFacts): TrackFacts => ({
  ...facts,
  title: facts.title.slice(0, LONGEST_NAME),
  artist: facts.artist.slice(0, LONGEST_NAME),
});
