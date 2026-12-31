"use client";

import type { ChatEntry } from "@ohlalalune/contracts";
import { type FormEvent, Fragment, type UIEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { director, type ReportReason } from "@/api/director";
import { useStore } from "@/components/common/useStore";
import type { ChatScope, Visit } from "@/live/visit";
import { explain, formatMoment } from "@/text/format";
import { text } from "@/text/vi";

const LONGEST_MESSAGE = 200;
const REASONS = Object.keys(text.chat.reasons) as ReportReason[];
const SCOPES: readonly ChatScope[] = ["area", "table"];
/** Someone who scrolled further up than this is reading older messages. */
const NEAR_THE_END = 60;
/** Fewer than this leave the list half empty. */
const A_FULL_LIST = 12;
/** After such a silence the hour is written down. */
const SILENCE = 60 * 60_000;

interface ChatPanelProps {
  visit: Visit;
  scope: ChatScope;
  onScope(scope: ChatScope): void;
  isOff: boolean;
  onOff(isOff: boolean): void;
  /** Whether new words are shown while this panel is closed. */
  hasMurmurs: boolean;
  onMurmurs(isOn: boolean): void;
  onBlock(guestId: string, displayName: string): void;
}

export function ChatPanel(props: ChatPanelProps) {
  const { hasMurmurs, isOff, onBlock, onMurmurs, onOff, onScope, scope, visit } = props;
  const { canChat, chat, chatRejection, guestId, isWholeChat, table } = useStore(visit.store);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const isAtTheEnd = useRef(true);
  const entries = chat.filter((entry) => entry.scope === scope);
  const lastId = entries.at(-1)?.chatMessageId;

  // The list opens at the newest message and stays there, unless the
  // guest has scrolled up to read.
  useEffect(() => {
    if (list.current && isAtTheEnd.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lastId, scope, isOff]);
  const noticeScrolling = ({ currentTarget: element }: UIEvent<HTMLUListElement>) => {
    isAtTheEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_THE_END;
  };

  // Older messages come in above the ones the guest is reading, which stay where they are.
  const firstId = entries[0]?.chatMessageId;
  const belowTheTop = useRef<number | null>(null);
  const isReading = useRef(false);
  const readEarlier = useCallback(async () => {
    if (isReading.current) return;
    isReading.current = true;
    const element = list.current;
    belowTheTop.current = element && element.scrollHeight - element.scrollTop;
    await visit.readEarlier(scope).catch(() => {}); // opening the panel again asks again
    isReading.current = false;
  }, [scope, visit]);
  useLayoutEffect(() => {
    const element = list.current;
    if (element && belowTheTop.current !== null && !isAtTheEnd.current) {
      element.scrollTop = element.scrollHeight - belowTheTop.current;
    }
    belowTheTop.current = null;
  }, [firstId]);
  const isWhole = isWholeChat[scope];
  const isHalfEmpty = guestId !== null && !isWhole && entries.length < A_FULL_LIST && (scope === "area" || table !== null);
  useEffect(() => {
    if (isHalfEmpty && !isOff) void readEarlier();
  }, [isHalfEmpty, isOff, readEarlier]);

  const show = (name: ChatScope) => {
    isAtTheEnd.current = true;
    onScope(name);
  };

  if (isOff) {
    return (
      <>
        <p>{text.chat.isOff}</p>
        <button type="button" onClick={() => onOff(false)}>
          {text.chat.turnOn}
        </button>
      </>
    );
  }

  const say = (words: string): boolean => {
    setNotice(null);
    const isSent = visit.say(scope, words);
    if (!isSent) setNotice(text.chat.rejections.unavailable ?? null);
    return isSent;
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    const words = draft.trim();
    if (words && say(words)) setDraft("");
  };
  const isSilent = !entries.some((entry) => entry.guestId === guestId);
  const report = async (entry: ChatEntry, reason: ReportReason) => {
    try {
      await director.reportMessage(entry.chatMessageId, reason);
      setNotice(text.chat.reported);
    } catch (error) {
      setNotice(explain(error));
    }
  };
  const problem = notice ?? (chatRejection ? (text.chat.rejections[chatRejection] ?? null) : null);

  return (
    <div className="chat">
      <div className="tabs" role="tablist">
        {SCOPES.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={scope === name} onClick={() => show(name)}>
            {text.chat[name]}
          </button>
        ))}
      </div>
      <ul ref={list} aria-live="polite" onScroll={noticeScrolling}>
        {entries.length === 0 && <li className="hint">{scope === "table" && !table ? text.chat.noTable : text.chat.empty}</li>}
        {entries.length >= A_FULL_LIST && !isWhole && (
          <li className="earlier">
            <button type="button" onClick={() => void readEarlier()}>
              {text.chat.earlier}
            </button>
          </li>
        )}
        {entries.map((entry, index) => (
          <Fragment key={entry.chatMessageId}>
            {isAfterSilence(entry.sentAtMilliseconds, entries[index - 1]?.sentAtMilliseconds, visit.serverNow()) && (
              <li className="when">{formatMoment(entry.sentAtMilliseconds, visit.serverNow())}</li>
            )}
            <li>
              <p>
                <strong>{entry.guestId === guestId ? text.chat.you : entry.displayName}</strong>{" "}
                {entry.isCompanion && (
                  <>
                    <span className="companion" title={text.chat.companionHint}>
                      {text.chat.companion}
                    </span>{" "}
                  </>
                )}
                {entry.text}
              </p>
              {entry.guestId && entry.guestId !== guestId && !entry.isCompanion && (
                <details>
                  <summary aria-label={text.chat.more(entry.displayName)}>⋯</summary>
                  <div className="menu">
                    {REASONS.map((reason) => (
                      <button key={reason} type="button" onClick={() => void report(entry, reason)}>
                        {text.chat.report}: {text.chat.reasons[reason]}
                      </button>
                    ))}
                    <button type="button" onClick={() => onBlock(entry.guestId, entry.displayName)}>
                      {text.chat.block(entry.displayName)}
                    </button>
                  </div>
                </details>
              )}
            </li>
          </Fragment>
        ))}
      </ul>
      {problem && <p role="alert">{problem}</p>}
      {canChat && isSilent && draft === "" && (scope === "area" || table) && (
        <div className="openers">
          {text.chat.openers.map((words) => (
            <button key={words} type="button" onClick={() => say(words)}>
              {words}
            </button>
          ))}
        </div>
      )}
      {canChat ? (
        <form onSubmit={send}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={LONGEST_MESSAGE}
            placeholder={text.chat.placeholder}
            aria-label={text.chat.placeholder}
            disabled={scope === "table" && !table}
          />
          <button type="submit" className="primary">
            {text.chat.send}
          </button>
        </form>
      ) : (
        <InvitationForm visit={visit} />
      )}
      {/* Said before the first words, not after them. */}
      {isSilent && <small>{text.chat.kept}</small>}
      <div className="chatChoices">
        <label>
          <input type="checkbox" checked={hasMurmurs} onChange={(event) => onMurmurs(event.target.checked)} />
          {text.chat.showsMurmurs}
        </label>
        <button type="button" onClick={() => onOff(true)}>
          {text.chat.off}
        </button>
      </div>
    </div>
  );
}

/** The first message of the list needs its hour only when it is old. */
const isAfterSilence = (sentAt: number, previousAt: number | undefined, now: number) =>
  previousAt === undefined ? now - sentAt > SILENCE : sentAt - previousAt > SILENCE;

function InvitationForm({ visit }: { visit: Visit }) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    try {
      const guest = await director.openGuestSession(visit.store.read().displayName, code.trim());
      if (guest.canChat) visit.renewAdmission();
      else setProblem(text.chat.wrongCode);
    } catch (error) {
      setProblem(explain(error));
    }
  };
  return (
    <form onSubmit={submit} className="invitation">
      <p>{text.chat.notAllowed}</p>
      <input
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder={text.chat.invitationCode}
        aria-label={text.chat.invitationCode}
        autoComplete="off"
      />
      <button type="submit">{text.chat.useCode}</button>
      {problem && <p role="alert">{problem}</p>}
    </form>
  );
}
