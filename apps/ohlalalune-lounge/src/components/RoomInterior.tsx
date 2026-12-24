"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { director } from "@/api/director";
import type { Visit } from "@/live/visit";
import type { VoiceCall } from "@/live/voiceCall";
import type { Room } from "@/room/room";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { ActionBar, type PanelName } from "./ActionBar";
import { Caption } from "./Caption";
import { ChatPanel } from "./ChatPanel";
import { recall, remember } from "./remembered";
import { RequestPanel } from "./RequestPanel";
import { StubPanel } from "./StubPanel";
import { TablePanel } from "./TablePanel";
import { useStore } from "./useStore";
import { VoicePanel } from "./VoicePanel";

const CHAT_OFF_KEY = "isChatOff";
const BLOCKED_KEY = "blockedGuests";
const TOAST_MILLISECONDS = 3_500;

interface RoomInteriorProps {
  visit: Visit;
  room: Room;
  call: VoiceCall;
}

/** Everything around the canvas while the guest is inside. */
export function RoomInterior({ call, room, visit }: RoomInteriorProps) {
  const view = useStore(room.view);
  const state = useStore(visit.store);
  const { status: voiceStatus } = useStore(call.store);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [isChatOff, setIsChatOff] = useState(() => recall(CHAT_OFF_KEY) === "yes");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const kind = view.segment?.kind ?? "waiting";
  const { content, table } = state;
  const isOnce = content?.mode === "once";

  const say = useCallback((words: string) => {
    clearTimeout(toastTimer.current);
    setToast(words);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MILLISECONDS);
  }, []);

  useEffect(() => {
    const first = visit.takeNotice();
    const timer = first ? setTimeout(() => say(first)) : undefined;
    const stop = visit.listen({ onTableGesture: ({ displayName, key }) => say(`${displayName} ${text.tableGestures[key]}`) });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [say, visit]);

  // People speak more softly while somebody sings.
  useEffect(() => call.setWhispering(kind === "song"), [call, kind]);
  // Leaving the table means leaving its conversation.
  const tableId = table?.tableId;
  useEffect(() => () => call.leave(), [call, tableId]);
  useEffect(() => call.setBlocked(readBlocked()), [call]);

  // The stub is handed out when the show ends.
  const [previousKind, setPreviousKind] = useState(kind);
  if (kind !== previousKind) {
    setPreviousKind(kind);
    if (kind === "finished" && isOnce) setPanel("stub");
  }

  const block = async (guestId: string, displayName: string) => {
    try {
      await director.blockGuest(guestId);
      const blocked = readBlocked().add(guestId);
      remember(BLOCKED_KEY, [...blocked].join());
      call.setBlocked(blocked);
      visit.hideMessagesOf(guestId);
      say(text.chat.blocked(displayName));
    } catch (error) {
      say(explain(error));
    }
  };
  const turnChatOff = (isOff: boolean) => {
    remember(CHAT_OFF_KEY, isOff ? "yes" : "no");
    setIsChatOff(isOff);
    if (isOff) call.leave();
  };

  const panels: PanelName[] = isOnce ? ["request", "table", "chat"] : ["table", "chat"];
  if (kind === "finished" && isOnce) panels.unshift("stub");
  // In the dark nothing asks for attention.
  const shownPanel = kind === "blackout" ? null : panel;
  const { screen } = view;
  const audienceCount = state.pulse.audienceCount;

  return (
    <>
      <header className="roomHeader">
        <Caption view={view} startsAt={kind === "waiting" ? (view.segment?.endsAtMilliseconds ?? null) : null} />
        <div className="status">
          {state.connection === "lost" && <span role="status">{text.room.reconnecting}</span>}
          {state.connection === "open" && audienceCount !== undefined && (
            <span className="count">{text.room.audience(audienceCount)}</span>
          )}
          <button type="button" aria-pressed={view.isMuted} onClick={() => room.toggleMute()}>
            {view.isMuted ? text.room.unmute : text.room.mute}
          </button>
          <Link href="/">{text.room.leave}</Link>
        </div>
      </header>
      {screen && (view.isWaitingForGuest || !view.isFollowingShow) && (
        <div className="underScreen" style={{ top: screen.y + screen.height + 10, left: screen.x, width: screen.width }}>
          {view.isWaitingForGuest ? (
            <p role="status">{text.room.pressPlay}</p>
          ) : (
            <button type="button" className="primary" onClick={() => room.returnToShow()}>
              {text.room.returnToShow}
            </button>
          )}
        </div>
      )}
      {!screen && view.isWaitingForGuest && (
        <button type="button" className="primary startSound" onClick={() => room.returnToShow()}>
          {text.room.startSound}
        </button>
      )}
      {(toast ?? state.refusal) && (
        <p className="toast" role="status">
          {toast ?? (state.refusal === "too_many_connections" ? text.room.refused.too_many_connections : text.room.refused.other)}
        </p>
      )}
      <ActionBar
        segmentKind={kind}
        hasTable={table !== null}
        panels={panels}
        openPanel={shownPanel}
        lit={view}
        onGesture={(key) => room.gesture(key)}
        onSip={() => room.sip()}
        onPanel={(name) => setPanel(panel === name ? null : name)}
      />
      {shownPanel && (
        <aside className={kind === "song" ? "dock isDim" : "dock"} aria-label={text.room.panels[shownPanel]}>
          <div className="dockHeader">
            <h2>{text.room.panels[shownPanel]}</h2>
            <button type="button" onClick={() => setPanel(null)}>
              {text.room.closePanel}
            </button>
          </div>
          {shownPanel === "chat" && (
            <ChatPanel
              visit={visit}
              isOff={isChatOff}
              onOff={turnChatOff}
              onBlock={(guestId, name) => void block(guestId, name)}
            />
          )}
          {shownPanel === "request" && <RequestPanel showId={visit.showId} serverNow={visit.serverNow} />}
          {shownPanel === "stub" && <StubPanel showId={visit.showId} />}
          {shownPanel === "table" && (
            <>
              <TablePanel
                key={table?.tableId}
                showId={visit.showId}
                guestId={state.guestId}
                table={table}
                onTable={(changed) => visit.setTable(changed)}
                onBlock={(guestId, name) => void block(guestId, name)}
              />
              {table && !isChatOff && (state.canChat || voiceStatus !== "idle") && <VoicePanel call={call} table={table} />}
            </>
          )}
        </aside>
      )}
    </>
  );
}

const readBlocked = () => new Set((recall(BLOCKED_KEY) ?? "").split(",").filter(Boolean));
