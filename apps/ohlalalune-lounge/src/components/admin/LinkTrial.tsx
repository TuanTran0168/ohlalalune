"use client";

import { useEffect, useRef } from "react";

import { type TrackFacts, TrackPreview } from "@/playback/trackPreview";

const PATIENCE_MILLISECONDS = 12_000;

interface LinkTrialProps {
  provider: string;
  trackId: string;
  onFacts(facts: TrackFacts): void;
  onRefused(): void;
  /** Some players tell nothing before somebody presses play. */
  onSilent(): void;
}

/** A song that does not play here would leave the whole room waiting. */
export function LinkTrial({ provider, trackId, ...listener }: LinkTrialProps) {
  const holder = useRef<HTMLDivElement>(null);
  const tell = useRef(listener);
  useEffect(() => {
    tell.current = listener;
  });
  useEffect(() => {
    if (!holder.current) return;
    const preview = new TrackPreview(holder.current, provider, trackId, {
      onFacts: (facts) => tell.current.onFacts(facts),
      onRefused: () => tell.current.onRefused(),
    });
    const patience = setTimeout(() => tell.current.onSilent(), PATIENCE_MILLISECONDS);
    return () => {
      clearTimeout(patience);
      preview.dispose();
    };
  }, [provider, trackId]);
  return <div className="linkTrial" ref={holder} />;
}
