"use client";

import { useCallback, useEffect, useState } from "react";

import { sendPart } from "@/api/sendPart";
import { house, type Permission, type StaffMember } from "@/api/staff";
import { useStore } from "@/components/common/useStore";
import { UploadDesk } from "@/live/uploadDesk";
import { houseText } from "@/text/house";

import { EMPTY_EVENING } from "./Composer";
import { HouseIcon } from "./HouseIcon";
import { groupsFor, SCREEN_GROUPS, type ScreenKey } from "./officeScreens";
import { NEW_ROOM } from "./Rooms";
import { SignIn } from "./SignIn";
import { isSignedOut } from "./useHouse";

const SCREENS = SCREEN_GROUPS.flatMap(({ screens }) => screens);
const RECOGNISE_AGAIN_AFTER = 5_000;

/** The office behind the lounge. What each account may do is decided by the Director. */
export function HouseOffice() {
  const [member, setMember] = useState<StaffMember | null>(null);
  const [isKnown, setIsKnown] = useState(false);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [tab, setTab] = useState<ScreenKey>("shows");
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
      const asked = SCREENS.find(({ key }) => location.hash === `#${key}`);
      if (asked) setTab(asked.key);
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

  const may = (permission: Permission) => member?.permissions.includes(permission) ?? false;
  const groups = groupsFor(may);
  // Somebody else may have signed in, who may see less.
  const open = groups.flatMap(({ screens }) => screens).find(({ key }) => key === tab) ?? groups[0]?.screens[0];

  if (!member || !open) {
    return (
      <main className="office doorway">
        {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
        {!isKnown && !isUnavailable && <p role="status">{houseText.signIn.checking}</p>}
        {isKnown && !member && <SignIn onSignedIn={setMember} />}
      </main>
    );
  }
  return (
    <main className="office">
      <header className="officeSide">
        <h1 className="withLogo">{houseText.title}</h1>
        <div className="officeTabs" role="tablist" aria-label={houseText.title}>
          {groups.map(({ key: group, screens }) => (
            <div className="tabGroup" role="presentation" key={group}>
              <span aria-hidden="true">{houseText.tabGroups[group]}</span>
              {screens.map(({ icon, key }) => (
                <button
                  key={key}
                  ref={open.key === key ? bringIntoView : undefined}
                  type="button"
                  role="tab"
                  aria-selected={open.key === key}
                  onClick={() => setTab(key)}
                >
                  <HouseIcon name={icon} />
                  {houseText.tabs[key]}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="whoAmI">
          <p>{houseText.signedInAs(member.username, member.role)}</p>
          {/* A real page load, so that the browser asks before an upload is lost. */}
          <a href="/">{houseText.toLounge}</a>
          <button className="button" type="button" onClick={signOut}>
            <HouseIcon name="leave" />
            <span>{houseText.signOut}</span>
          </button>
        </div>
      </header>
      {/* A new element for every screen, so that it comes in from its beginning. */}
      <div className="officeScreen" role="tabpanel" aria-label={houseText.tabs[open.key]} key={open.key}>
        <h2 className="screenTitle">{houseText.tabs[open.key]}</h2>
        {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
        {open.open({ may, uploads: desk, draft, onDraft: setDraft, room, onRoom: setRoom, onSignedOut: forget })}
      </div>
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
