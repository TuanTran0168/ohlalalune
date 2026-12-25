import { type CSSProperties, useState } from "react";

import type { HouseStatistics } from "@/api/staff";
import { houseText } from "@/text/house";

const words = houseText.statistics;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** Monday first, as in every Vietnamese calendar. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const LABEL_EVERY = 6;
/** Somebody was there, so the lamp is on, however few they were. */
const FAINTEST = 0.18;

type Hour = HouseStatistics["hours"][number];

const isSame = (hour: Hour, other: Hour) => hour.weekday === other.weekday && hour.hour === other.hour;

/** When people come: a table whose cells glow. */
export function WeekHours({ hours }: { hours: Hour[] }) {
  const [pointed, setPointed] = useState<Hour | null>(null);
  const fullest = hours.reduce<Hour | null>(
    (best, hour) => (hour.averageAudience > (best?.averageAudience ?? 0) ? hour : best),
    null,
  );
  if (!fullest) return <p>{words.empty}</p>;
  const shown = pointed ?? fullest;
  return (
    <>
      <p role="status">{pointed ? words.hour(shown) : words.fullestHour(shown)}</p>
      <table className="weekHours">
        <thead>
          <tr>
            <td />
            {HOURS.map((hour) => (
              <th key={hour} scope="col" aria-label={words.oClock(hour)}>
                {hour % LABEL_EVERY === 0 ? hour : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEKDAYS.map((weekday) => (
            <tr key={weekday}>
              <th scope="row">{words.weekdays[weekday]}</th>
              {HOURS.map((hour) => {
                const cell = hours.find((other) => isSame(other, { weekday, hour, averageAudience: 0 }));
                const audience = cell?.averageAudience ?? 0;
                const glow = audience && FAINTEST + (1 - FAINTEST) * (audience / fullest.averageAudience);
                const here = { weekday, hour, averageAudience: audience };
                return (
                  <td
                    key={hour}
                    style={{ "--glow": glow } as CSSProperties}
                    data-chosen={isSame(here, shown) || undefined}
                    onPointerEnter={() => setPointed(here)}
                    onPointerDown={() => setPointed(here)}
                  >
                    <span className="onlyRead">{words.people(audience)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="quietWords glowScale">
        {words.nobody} <span /> {words.people(fullest.averageAudience)}
      </p>
    </>
  );
}
