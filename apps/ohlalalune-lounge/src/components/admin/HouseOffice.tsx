"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { house, type Permission, type StaffMember } from "@/api/staff";
import { houseText } from "@/text/house";
import { text } from "@/text/vi";

import { ActionLog } from "./ActionLog";
import { HouseShows } from "./HouseShows";
import { ScheduleForm } from "./ScheduleForm";
import { SignIn } from "./SignIn";
import { isSignedOut, useFresh } from "./useHouse";
import { Vouchers } from "./Vouchers";

type TabKey = keyof typeof houseText.tabs;
const TAB_KEYS = Object.keys(houseText.tabs) as TabKey[];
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
  const forget = useCallback(() => setMember(null), []);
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
        forget();
      },
      () => setIsUnavailable(true),
    );

  return (
    <main className="page office">
      <header className="officeHeader">
        <h1>{houseText.title}</h1>
        <p>
          {member && houseText.signedInAs(member.username, member.role)}
          <Link href="/">{text.siteName}</Link>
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
            {TAB_KEYS.map((key) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
                {houseText.tabs[key]}
              </button>
            ))}
          </div>
          <OpenTab tab={tab} member={member} onSignedOut={forget} />
        </>
      )}
    </main>
  );
}

function OpenTab({ member, onSignedOut, tab }: { tab: TabKey; member: StaffMember; onSignedOut(): void }) {
  const may = (permission: Permission) => member.permissions.includes(permission);
  if (tab === "vouchers") return <Vouchers may={may} onSignedOut={onSignedOut} />;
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
        {answer && <HouseShows shows={answer.shows} may={may} onChanged={refresh} onSignedOut={onSignedOut} />}
      </div>
      {!may("schedule_shows") && <p>{houseText.missingPermission.schedule_shows}</p>}
      {may("schedule_shows") && programmes.answer && (
        <ScheduleForm programmes={programmes.answer.programmes} onChanged={refresh} onSignedOut={onSignedOut} />
      )}
    </div>
  );
}
