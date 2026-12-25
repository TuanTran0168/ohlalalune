"use client";

import { house } from "@/api/staff";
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
      {answer?.actions.length === 0 && <p>{words.none}</p>}
      <ol className="log">
        {answer?.actions.map((entry) => (
          <li key={`${entry.createdAtMilliseconds}/${entry.action}/${entry.subject}`}>
            <time dateTime={new Date(entry.createdAtMilliseconds).toISOString()}>
              {formatTime(entry.createdAtMilliseconds)}, {formatDate(entry.createdAtMilliseconds)}
            </time>
            <p>
              <strong>{entry.username}</strong> {words.sentences[entry.action](entry.details, entry.subject)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
