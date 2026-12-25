"use client";

import { house, type Permission } from "@/api/staff";
import { houseText } from "@/text/house";

import { FailedRefunds } from "./FailedRefunds";
import { HouseShows } from "./HouseShows";
import { ScheduleForm } from "./ScheduleForm";
import { useFresh } from "./useHouse";

/** Often enough to watch tickets being sold. */
const SHOWS_EVERY = 2_000;
const PROGRAMMES_EVERY = 60_000;

/** What is on, what is coming, and the pad to plan the next evening on. */
export function Calendar({ may, onSignedOut }: { may(permission: Permission): boolean; onSignedOut(): void }) {
  const { answer, isUnavailable, refresh } = useFresh(house.listShows, SHOWS_EVERY, onSignedOut);
  const programmes = useFresh(house.listProgrammes, PROGRAMMES_EVERY, onSignedOut);
  return (
    <div className="desk">
      <div className="pile">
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
      {!may("schedule_shows") && <p className="quietWords">{houseText.missingPermission.schedule_shows}</p>}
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
