"use client";

import type { TableView } from "@ohlalalune/contracts";
import { type KeyboardEvent, useState } from "react";

import { useStore } from "@/components/common/useStore";
import type { VoiceCall } from "@/live/voiceCall";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.table.voice;

export function VoicePanel({ call, table }: { call: VoiceCall; table: TableView }) {
  const { isMicrophoneRefused, isTalking, speaking, status } = useStore(call.store);
  const [problem, setProblem] = useState<string | null>(null);

  const join = async () => {
    setProblem(null);
    try {
      await call.join(table.tableId);
    } catch (error) {
      setProblem(explain(error));
    }
  };
  const holdKey = (isTalking: boolean) => (event: KeyboardEvent) => {
    if ((event.key !== " " && event.key !== "Enter") || event.repeat) return;
    event.preventDefault();
    void call.talk(isTalking);
  };

  if (status !== "joined") {
    return (
      <div className="voice">
        <button type="button" disabled={status === "connecting"} onClick={() => void join()}>
          {status === "connecting" ? words.connecting : words.join}
        </button>
        <small>{words.headphones}</small>
        {problem && <p role="alert">{problem}</p>}
      </div>
    );
  }
  const names = table.seats.filter((seat) => speaking.includes(seat.guestId)).map((seat) => seat.displayName);
  return (
    <div className="voice">
      <button
        type="button"
        className="primary holdToTalk"
        aria-pressed={isTalking}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          void call.talk(true);
        }}
        onPointerUp={() => void call.talk(false)}
        onPointerCancel={() => void call.talk(false)}
        onBlur={() => void call.talk(false)}
        onKeyDown={holdKey(true)}
        onKeyUp={holdKey(false)}
        onContextMenu={(event) => event.preventDefault()}
      >
        {isTalking ? words.talking : words.hold}
      </button>
      <button type="button" onClick={() => call.leave()}>
        {words.leave}
      </button>
      {names.length > 0 && (
        <small aria-live="polite">
          {names.join(", ")} {words.speaking}
        </small>
      )}
      {isMicrophoneRefused && <p role="alert">{words.noMicrophone}</p>}
    </div>
  );
}
