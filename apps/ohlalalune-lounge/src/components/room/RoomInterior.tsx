"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";

import { director } from "@/api/director";
import { recall, remember } from "@/components/common/remembered";
import { useStore } from "@/components/common/useStore";
import { NoticeWatch } from "@/live/noticeBoard";
import type { ChatScope, Visit } from "@/live/visit";
import type { VoiceCall } from "@/live/voiceCall";
import { walkOverTo } from "@/live/walkOver";
import type { Room } from "@/stage/room/room";
import { explain, formatTime } from "@/text/format";
import { text } from "@/text/vi";

import { ActionBar, type PanelName } from "./ActionBar";
import { Caption } from "./Caption";
import { ChatPanel } from "./ChatPanel";
import { EncoreMeter } from "./EncoreMeter";
import { GuestSongsPanel } from "./GuestSongsPanel";
import { Murmur } from "./Murmur";
import { PlaybackHint } from "./PlaybackHint";
import { RequestPanel } from "./RequestPanel";
import { RoomsPanel } from "./RoomsPanel";
import { SetListPanel } from "./SetListPanel";
import { needsPlayer, SoundPanel } from "./SoundPanel";
import { StubPanel } from "./StubPanel";
import { TablePanel } from "./TablePanel";
import { useAwakeScreen } from "./useAwakeScreen";
import { useFavouriteSongs } from "./useFavouriteSongs";
import { useUnreadChat } from "./useUnreadChat";
import { VoicePanel } from "./VoicePanel";

/** The room is counted every few seconds, and whoever has just come in is not nobody. */
const YOURSELF = 1;
const CHAT_OFF_KEY = "isChatOff";
const MURMURS_OFF_KEY = "areMurmursOff";
/** These hang in a frame, unless the show blends them into the room. */
const VIDEO_SOURCES = new Set(["youtube", "embedded", "licensed_video"]);
const BLOCKED_KEY = "blockedGuests";
const TOAST_MILLISECONDS = 3_500;
const READING_MILLISECONDS_PER_LETTER = 70;
const NOTICES_EVERY = 60_000;
/** Nothing plays any more. */
const OVER = new Set(["closed", "finished", "cancelled"]);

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
  const router = useRouter();
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [isChatOff, setIsChatOff] = useState(() => recall(CHAT_OFF_KEY) === "yes");
  const [hasMurmurs, setHasMurmurs] = useState(() => recall(MURMURS_OFF_KEY) !== "yes");
  const [chatScope, setChatScope] = useState<ChatScope>("area");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const kind = view.segment?.kind ?? "waiting";
  const { content, table } = state;
  const [isAwake, setIsAwake] = useAwakeScreen(!OVER.has(kind) && !view.isAsleep);
  const isOnce = content?.mode === "once";
  const favourites = useFavouriteSongs(visit.showId, state.cue?.order[0]);

  const say = useCallback((words: string) => {
    clearTimeout(toastTimer.current);
    setToast(words);
    toastTimer.current = setTimeout(
      () => setToast(null),
      Math.max(TOAST_MILLISECONDS, words.length * READING_MILLISECONDS_PER_LETTER),
    );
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

  // The button stays for the whole evening: one that came and went with the songs would move its neighbours.
  const hasFramedVideo = Object.values(content?.performances ?? {}).some(({ source }) => VIDEO_SOURCES.has(source.kind));

  const hasPlayer = needsPlayer(content);

  // A place that is free again, or another evening that begins soon.
  useEffect(() => {
    const watch = new NoticeWatch(director, ({ kind, showTitle, songTitle, startsAtMilliseconds }) =>
      say(text.notices.sentences[kind](showTitle, formatTime(startsAtMilliseconds), songTitle)),
    );
    const look = () => void watch.look().catch(() => {});
    look();
    const timer = setInterval(look, NOTICES_EVERY);
    return () => clearInterval(timer);
  }, [say]);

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
  const walkTo = (address: string) => {
    // The next page is fetched on the way to the door.
    router.prefetch(address);
    void room.walkOut().then(() => router.push(address));
  };
  const goNextDoor = (showId: string) => {
    walkOverTo(showId);
    walkTo(`/shows/${showId}`);
  };
  const goHome = (event: MouseEvent) => {
    // Another tab, or another window, is no reason to get up.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    walkTo("/");
  };
  const performanceId = kind === "song" ? view.segment?.performanceId : undefined;
  const likeSong = async (id: string, title = content?.performances[id]?.title ?? "") => {
    try {
      say((await favourites.toggle(id)) ? text.favourites.kept(title) : text.favourites.dropped(title));
    } catch (error) {
      say(explain(error));
    }
  };
  const turnChatOff = (isOff: boolean) => {
    remember(CHAT_OFF_KEY, isOff ? "yes" : "no");
    setIsChatOff(isOff);
    if (isOff) call.leave();
  };

  const turnMurmurs = (isOn: boolean) => {
    remember(MURMURS_OFF_KEY, isOn ? "no" : "yes");
    setHasMurmurs(isOn);
  };

  const panels: PanelName[] = ["songs", "request", "table", "chat", "rooms", "sound"];
  if (kind === "finished" && isOnce) panels.unshift("stub");
  // In the dark nothing asks for attention.
  const shownPanel = kind === "blackout" ? null : panel;
  const unread = useUnreadChat(visit, shownPanel === "chat");
  // Whatever the guest has to read or press comes first.
  const isAsked = toast !== null || state.refusal !== null || view.isWaitingForGuest || !view.isFollowingShow;
  const hasQuietPlace = kind !== "blackout" && view.hasRoomForWords && !isAsked;
  const { audienceCount, companionCount = 0, gestures } = state.pulse;
  const encoreShare = view.segment?.encoreShare;

  return (
    <>
      <header className="roomHeader">
        <Caption
          view={view}
          isEvening={isOnce}
          serverNow={visit.serverNow}
          startsAt={kind === "waiting" ? (view.segment?.endsAtMilliseconds ?? null) : null}
        />
        <div className="status">
          {state.connection === "lost" && <span role="status">{text.room.reconnecting}</span>}
          {state.connection === "open" && audienceCount !== undefined && (
            <span className="count">
              {text.room.audience(Math.max(YOURSELF, audienceCount - companionCount), companionCount)}
            </span>
          )}
          <button type="button" aria-pressed={view.isMuted} onClick={() => room.toggleMute()}>
            {view.isMuted ? text.room.unmute : text.room.mute}
          </button>
          <Link href="/" onClick={goHome}>
            {text.room.leave}
          </Link>
        </div>
      </header>
      <PlaybackHint room={room} view={view} />
      {encoreShare !== undefined && <EncoreMeter share={gestures.encore?.share ?? 0} needed={encoreShare} />}
      {(toast ?? state.refusal) && (
        <p className="toast" role="status">
          {toast ?? text.room.refused[state.refusal ?? ""] ?? text.room.refused.other}
        </p>
      )}
      {hasMurmurs && !isChatOff && hasQuietPlace && (
        <Murmur
          unread={unread}
          onOpen={(scope) => {
            setChatScope(scope);
            setPanel("chat");
          }}
        />
      )}
      <ActionBar
        segmentKind={kind}
        hasTable={table !== null}
        isEncorePossible={encoreShare !== undefined}
        panels={panels}
        openPanel={shownPanel}
        unreadCount={isChatOff ? 0 : unread.length}
        lit={view}
        song={performanceId ? { isLiked: favourites.liked.has(performanceId), onLike: () => void likeSong(performanceId) } : null}
        singerView={hasFramedVideo ? { isOn: view.isSingerFirst, onTurn: () => room.setSingerFirst(!view.isSingerFirst) } : null}
        onGesture={(key) => room.gesture(key)}
        onSip={() => room.sip()}
        onPanel={(name) => setPanel(panel === name ? null : name)}
      />
      {shownPanel && (
        <aside key={shownPanel} className={kind === "song" ? "dock isDim" : "dock"} aria-label={text.room.panels[shownPanel]}>
          <div className="dockHeader">
            <h2>{text.room.panels[shownPanel]}</h2>
            <button type="button" onClick={() => setPanel(null)}>
              {text.room.closePanel}
            </button>
          </div>
          {shownPanel === "chat" && (
            <ChatPanel
              visit={visit}
              scope={chatScope}
              onScope={setChatScope}
              isOff={isChatOff}
              onOff={turnChatOff}
              hasMurmurs={hasMurmurs}
              onMurmurs={turnMurmurs}
              onBlock={(guestId, name) => void block(guestId, name)}
            />
          )}
          {shownPanel === "songs" && view.segment && (
            <SetListPanel
              visit={visit}
              segment={view.segment}
              isEndless={!isOnce}
              liked={favourites.liked}
              onLike={(id, title) => void likeSong(id, title)}
              onRequest={isOnce ? () => setPanel("request") : undefined}
            />
          )}
          {shownPanel === "request" && isOnce && <RequestPanel showId={visit.showId} serverNow={visit.serverNow} />}
          {shownPanel === "request" && !isOnce && view.segment && <GuestSongsPanel visit={visit} segment={view.segment} />}
          {shownPanel === "rooms" && <RoomsPanel showId={visit.showId} serverNow={visit.serverNow} onGo={goNextDoor} />}
          {shownPanel === "sound" && <SoundPanel room={room} isAwake={isAwake} onAwake={setIsAwake} hasPlayer={hasPlayer} />}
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
              {table && !isChatOff && state.hasVoice && (state.canChat || voiceStatus !== "idle") && (
                <VoicePanel call={call} table={table} />
              )}
            </>
          )}
        </aside>
      )}
    </>
  );
}

const readBlocked = () => new Set((recall(BLOCKED_KEY) ?? "").split(",").filter(Boolean));
