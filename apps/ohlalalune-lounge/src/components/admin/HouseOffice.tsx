"use client";

import { useCallback, useEffect, useState } from "react";

import { sendPart } from "@/api/sendPart";
import { house, type Permission, type StaffMember } from "@/api/staff";
import { useStore } from "@/components/useStore";
import { UploadDesk } from "@/live/uploadDesk";
import { houseText } from "@/text/house";
import { text } from "@/text/vi";

import { ActionLog } from "./ActionLog";
import { Composer, EMPTY_EVENING } from "./Composer";
import { FailedRefunds } from "./FailedRefunds";
import { HouseShows } from "./HouseShows";
import { NoticeSwitches } from "./NoticeSwitches";
import { Recordings } from "./Recordings";
import { NEW_ROOM, Rooms } from "./Rooms";
import { ScheduleForm } from "./ScheduleForm";
import { SeasonSwitches } from "./SeasonSwitches";
import { SignIn } from "./SignIn";
import { Statistics } from "./Statistics";
import { isSignedOut, useFresh } from "./useHouse";
import { Vouchers } from "./Vouchers";

type TabKey = keyof typeof houseText.tabs;
const TAB_KEYS = Object.keys(houseText.tabs) as TabKey[];
/** Tabs that would be empty for an account without this permission. */
const NEEDED_PERMISSIONS: Partial<Record<TabKey, Permission>> = {
  rooms: "schedule_shows",
  composer: "schedule_shows",
  recordings: "manage_recordings",
  notices: "switch_notices",
  seasons: "decorate_house",
};
/** Often enough to watch tickets being sold. */
const SHOWS_EVERY = 2_000;
const PROGRAMMES_EVERY = 60_000;
const RECOGNISE_AGAIN_AFTER = 5_000;

/** The office behind the lounge. What each account may do is decided by the Director. */
export function HouseOffice() {
  const [member, setMember] = useState<StaffMember | null>(null);
  const [isKnown, setIsKnown] = useState(false);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [tab, setTab] = useState<TabKey>("shows");
  // Kept here, so that an upload goes on while other tabs are open.
  const [desk] = useState(() => new UploadDesk(house, sendPart));
  const [draft, setDraft] = useState(EMPTY_EVENING);
  const [room, setRoom] = useState(NEW_ROOM);
  useUploadGuard(desk);
  const forget = useCallback(() => {
    desk.stopAll();
    setMember(null);
  }, [desk]);
  useEffect(() => {
    let retry: ReturnType<typeof setTimeout>;
    let isGone = false;
    const recognise = async () => {
      let known: StaffMember | null = null;
      let isAnswered = true;
      try {
        known = await house.whoAmI();
      } catch (error) {
        isAnswered = isSignedOut(error);
      }
      if (isGone) return;
      setIsUnavailable(!isAnswered);
      if (!isAnswered) {
        retry = setTimeout(() => void recognise(), RECOGNISE_AGAIN_AFTER);
        return;
      }
      const asked = TAB_KEYS.find((key) => location.hash === `#${key}`);
      if (asked) setTab(asked);
      setMember(known);
      setIsKnown(true);
    };
    void recognise();
    return () => {
      isGone = true;
      clearTimeout(retry);
    };
  }, []);
  const signOut = () =>
    void house.signOut().then(
      () => {
        setIsUnavailable(false);
        setDraft(EMPTY_EVENING);
        setRoom(NEW_ROOM);
        setTab("shows");
        forget();
      },
      () => setIsUnavailable(true),
    );

  // Somebody else may have signed in, who may see less.
  const shownTab = member && !tabsFor(member).includes(tab) ? "shows" : tab;

  return (
    <main className="page office">
      <header className="officeHeader">
        <h1>{houseText.title}</h1>
        <p>
          {member && houseText.signedInAs(member.username, member.role)}
          {/* A real page load, so that the browser asks before an upload is lost. */}
          <a className="wayBack" href="/">
            {text.siteName}
          </a>
          {member && (
            <button className="button" type="button" onClick={signOut}>
              {houseText.signOut}
            </button>
          )}
        </p>
      </header>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {!isKnown && !isUnavailable && <p role="status">{houseText.signIn.checking}</p>}
      {isKnown && !member && <SignIn onSignedIn={setMember} />}
      {member && (
        <>
          <div className="tabs" role="tablist">
            {tabsFor(member).map((key) => (
              <button
                key={key}
                ref={shownTab === key ? bringIntoView : undefined}
                type="button"
                role="tab"
                aria-selected={shownTab === key}
                onClick={() => setTab(key)}
              >
                {houseText.tabs[key]}
              </button>
            ))}
          </div>
          {shownTab === "composer" && <Composer draft={draft} onDraft={setDraft} onSignedOut={forget} />}
          {shownTab === "rooms" && (
            <Rooms
              room={room}
              onRoom={setRoom}
              may={(permission) => member.permissions.includes(permission)}
              onSignedOut={forget}
            />
          )}
          {shownTab !== "composer" && shownTab !== "rooms" && (
            <OpenTab tab={shownTab} desk={desk} member={member} onSignedOut={forget} />
          )}
        </>
      )}
    </main>
  );
}

/** Asks before the page is closed while a file is on its way. */
function useUploadGuard(desk: UploadDesk) {
  const isSending = Object.values(useStore(desk.store).uploads).some(({ status }) => status === "sending");
  useEffect(() => {
    if (!isSending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [isSending]);
}

/** On a phone the row of tabs is longer than the screen. */
const bringIntoView = (tab: HTMLElement | null) => tab?.scrollIntoView({ block: "nearest", inline: "nearest" });

const tabsFor = (member: StaffMember): TabKey[] =>
  TAB_KEYS.filter((key) => {
    const needed = NEEDED_PERMISSIONS[key];
    return !needed || member.permissions.includes(needed);
  });

function OpenTab({
  desk,
  member,
  onSignedOut,
  tab,
}: {
  tab: TabKey;
  desk: UploadDesk;
  member: StaffMember;
  onSignedOut(): void;
}) {
  const may = (permission: Permission) => member.permissions.includes(permission);
  if (tab === "statistics") return <Statistics onSignedOut={onSignedOut} />;
  if (tab === "recordings") return <Recordings desk={desk} onSignedOut={onSignedOut} />;
  if (tab === "vouchers") return <Vouchers may={may} onSignedOut={onSignedOut} />;
  if (tab === "notices") return <NoticeSwitches onSignedOut={onSignedOut} />;
  if (tab === "seasons") return <SeasonSwitches onSignedOut={onSignedOut} />;
  if (tab === "actions") return <ActionLog onSignedOut={onSignedOut} />;
  return <Calendar may={may} onSignedOut={onSignedOut} />;
}

function Calendar({ may, onSignedOut }: { may(permission: Permission): boolean; onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listShows, SHOWS_EVERY, onSignedOut);
  const programmes = useFresh(house.listProgrammes, PROGRAMMES_EVERY, onSignedOut);
  return (
    <div className="desk">
      <div>
        {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
        {may("repay_tickets") && <FailedRefunds onSignedOut={onSignedOut} />}
        {answer && (
          <HouseShows
            shows={answer.shows}
            acceptsCards={answer.acceptsCards}
            may={may}
            onChanged={refresh}
            onSignedOut={onSignedOut}
          />
        )}
      </div>
      {!may("schedule_shows") && <p>{houseText.missingPermission.schedule_shows}</p>}
      {may("schedule_shows") && answer && programmes.answer && (
        <ScheduleForm
          programmes={programmes.answer.programmes}
          acceptsCards={answer.acceptsCards}
          onChanged={refresh}
          onSignedOut={onSignedOut}
        />
      )}
    </div>
  );
}
