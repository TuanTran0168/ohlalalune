"use client";

import { house, type StaffAction } from "@/api/staff";
import { formatDate, formatTime } from "@/text/format";
import { houseText } from "@/text/house";

import { useFresh } from "./useHouse";

const words = houseText.actions;
const REFRESH_EVERY = 10_000;

export function ActionLog({ onSignedOut }: { onSignedOut(): void }) {
  const { answer, isUnavailable } = useFresh(house.listActions, REFRESH_EVERY, onSignedOut);
  return (
    <section>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {answer?.actions.length === 0 && <p className="empty">{words.none}</p>}
      {daysOf(answer?.actions ?? []).map(([day, entries]) => (
        <section className="slip" key={day}>
          <h3>{day}</h3>
          <ol className="log">
            {entries.map((entry) => (
              <li key={`${entry.createdAtMilliseconds}/${entry.action}/${entry.subject}`}>
                <time dateTime={new Date(entry.createdAtMilliseconds).toISOString()}>
                  {formatTime(entry.createdAtMilliseconds)}
                </time>
                <p>
                  <strong>{entry.username}</strong> {words.sentences[entry.action](entry.details, entry.subject)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </section>
  );
}

/** The list is ordered by time already, so a day is a run of entries. */
function daysOf(actions: StaffAction[]): [day: string, entries: StaffAction[]][] {
  const days = new Map<string, StaffAction[]>();
  for (const action of actions) {
    const day = formatDate(action.createdAtMilliseconds);
    days.set(day, [...(days.get(day) ?? []), action]);
  }
  return [...days];
}
