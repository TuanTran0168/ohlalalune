import type { ChatEntry } from "@ohlalalune/contracts";
import { useLayoutEffect, useMemo, useState } from "react";

import { useStore } from "@/components/common/useStore";
import type { Visit } from "@/live/visit";

/** What others said since the guest came in or last looked at the chat. */
export function useUnreadChat(visit: Visit, isReading: boolean): readonly ChatEntry[] {
  const { chat, guestId } = useStore(visit.store);
  const [seenUntil, setSeenUntil] = useState(visit.serverNow);
  // Closing the chat is the last look at it.
  useLayoutEffect(() => (isReading ? () => setSeenUntil(visit.serverNow()) : undefined), [isReading, visit]);
  return useMemo(
    () => (isReading ? [] : chat.filter((entry) => entry.sentAtMilliseconds > seenUntil && entry.guestId !== guestId)),
    [chat, guestId, isReading, seenUntil],
  );
}
