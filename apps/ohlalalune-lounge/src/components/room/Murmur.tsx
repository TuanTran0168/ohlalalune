import type { ChatEntry } from "@ohlalalune/contracts";
import { useEffect, useRef, useState } from "react";

import { text } from "@/text/vi";

/** A crowded area says more than anybody can read: only the newest words at each of these moments are shown. */
const NOT_SOONER_THAN = 4_000;
const SHOWN_FOR = 7_000;

interface MurmurProps {
  unread: readonly ChatEntry[];
  onOpen(scope: ChatEntry["scope"]): void;
}

/** What somebody just said, for a guest whose chat is closed. Pressing it opens the chat. */
export function Murmur({ onOpen, unread }: MurmurProps) {
  const [shown, setShown] = useState<ChatEntry | null>(null);
  const shownAt = useRef(-NOT_SOONER_THAN);
  const newest = unread.at(-1);

  useEffect(() => {
    if (!newest) return;
    const wait = Math.max(0, shownAt.current + NOT_SOONER_THAN - performance.now());
    const timer = setTimeout(() => {
      shownAt.current = performance.now();
      setShown(newest);
    }, wait);
    return () => clearTimeout(timer);
  }, [newest]);
  useEffect(() => {
    const timer = setTimeout(() => setShown(null), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [shown]);

  // It may have been taken away, or read, in the meantime.
  if (!shown || !unread.includes(shown)) return null;
  return (
    <button type="button" key={shown.chatMessageId} className="murmur" onClick={() => onOpen(shown.scope)}>
      <strong>{shown.displayName}</strong>
      {shown.isCompanion && <span className="companion">{text.chat.companion}</span>}
      <span className="words">{shown.text}</span>
    </button>
  );
}
