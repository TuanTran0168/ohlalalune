"use client";

import { useCallback, useState } from "react";

import { house, type HouseStatistics, STATISTICS_DAYS, type StatisticsDays } from "@/api/staff";
import { formatDuration, formatHouseDay, formatMoney } from "@/text/format";
import { houseText } from "@/text/house";

import { Columns, niceMaximum, Plot } from "./charts";
import { Figures } from "./Figures";
import { ShowReport } from "./ShowReport";
import { useFresh } from "./useHouse";
import { WeekHours } from "./WeekHours";

const words = houseText.statistics;
const REFRESH_EVERY = 60_000;
const HOUR_MILLISECONDS = 3_600_000;
const FULL_PERCENT = 100;

/** How the house did, and what happened in each evening. */
export function Statistics({ onSignedOut }: { onSignedOut(): void }) {
  const [days, setDays] = useState<StatisticsDays>(30);
  const [showId, setShowId] = useState<string | null>(null);
  if (showId) return <ShowReport showId={showId} onBack={() => setShowId(null)} onSignedOut={onSignedOut} />;
  return (
    <div className="statistics">
      <div className="periods" role="radiogroup" aria-label={words.period}>
        {STATISTICS_DAYS.map((choice) => (
          <label key={choice}>
            <input type="radio" name="period" checked={choice === days} onChange={() => setDays(choice)} />
            {words.lastDays(choice)}
          </label>
        ))}
      </div>
      <HouseReport key={days} days={days} onShow={setShowId} onSignedOut={onSignedOut} />
    </div>
  );
}

function HouseReport({ days, onShow, onSignedOut }: { days: StatisticsDays; onShow(showId: string): void; onSignedOut(): void }) {
  const read = useCallback(() => house.readStatistics(days), [days]);
  const { answer, isUnavailable } = useFresh(read, REFRESH_EVERY, onSignedOut);
  return (
    <>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {!answer && !isUnavailable && <p role="status">{words.loading}</p>}
      {answer && (
        <>
          <Totals statistics={answer} />
          <Days days={answer.days} />
          <section>
            <h2>{words.weekHours}</h2>
            <WeekHours hours={answer.hours} />
          </section>
          <Songs songs={answer.songs} />
          <Shows shows={answer.shows} onShow={onShow} />
        </>
      )}
    </>
  );
}

function Totals({ statistics: { before, totals } }: { statistics: HouseStatistics }) {
  const figure = (key: keyof typeof words.figures, write: (value: number) => string = words.count, more?: string) => ({
    name: words.figures[key],
    value: write(totals[key]),
    note: [more, words.compared(totals[key], before[key])].filter(Boolean).join(" · "),
  });
  return (
    <Figures
      figures={[
        figure("listenedMilliseconds", formatDuration),
        figure("largestAudience", words.people),
        figure("evenings"),
        figure("guests", words.people, words.returning(totals.returningGuests)),
        figure("ticketsSold", words.count, words.earned(words.count(totals.points), formatMoney(totals.vnd))),
        figure("messages"),
        figure("applauseMilliseconds", formatDuration),
        figure("flowers"),
      ]}
    />
  );
}

function Days({ days }: { days: HouseStatistics["days"] }) {
  const [index, setIndex] = useState<number | null>(null);
  const hours = days.map(({ listenedMilliseconds }) => listenedMilliseconds / HOUR_MILLISECONDS);
  const maximum = niceMaximum(hours);
  const describe = (day: HouseStatistics["days"][number]) => words.day(formatHouseDay(day.dayAtMilliseconds), day);
  const last = days.at(-1);
  const chosen = days[index ?? days.length - 1] ?? last;
  return (
    <section>
      <h2>{words.days}</h2>
      {chosen && <p role="status">{describe(chosen)}</p>}
      <Plot
        title={words.hoursHeard}
        maximum={words.hours(maximum)}
        reading={{ count: days.length, index, onIndex: setIndex }}
        valueText={chosen && describe(chosen)}
      >
        <Columns values={hours} maximum={maximum} chosen={index} />
      </Plot>
      <p className="plotEnds">
        <span>{days[0] && formatHouseDay(days[0].dayAtMilliseconds)}</span>
        <span>{words.today}</span>
      </p>
      <details>
        <summary>{words.asTable}</summary>
        <div className="wideTable">
          <table>
            <thead>
              <tr>
                {words.dayColumns.map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.toReversed().map((day) => (
                <tr key={day.dayAtMilliseconds}>
                  <th scope="row">{formatHouseDay(day.dayAtMilliseconds)}</th>
                  <td>{formatDuration(day.listenedMilliseconds)}</td>
                  <td>{words.count(day.largestAudience)}</td>
                  <td>{words.count(day.messages)}</td>
                  <td>{words.count(day.flowers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function Songs({ songs }: { songs: HouseStatistics["songs"] }) {
  const longest = songs[0]?.listenedMilliseconds ?? 1;
  return (
    <section>
      <h2>{words.songs}</h2>
      {songs.length === 0 && <p>{words.empty}</p>}
      <ol className="ranking">
        {songs.map((song) => (
          <li key={song.songKey}>
            <p>
              <strong>{song.title}</strong> <span className="quietWords">{song.artist}</span>
            </p>
            <p>{formatDuration(song.listenedMilliseconds)}</p>
            <span className="bar" style={{ width: `${(song.listenedMilliseconds / longest) * FULL_PERCENT}%` }} />
            <p className="quietWords">{words.song(song)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Shows({ onShow, shows }: { shows: HouseStatistics["shows"]; onShow(showId: string): void }) {
  return (
    <section>
      <h2>{words.shows}</h2>
      {shows.length === 0 && <p>{words.empty}</p>}
      <ul className="showList">
        {shows.map((show) => (
          <li key={show.showId}>
            <button type="button" onClick={() => onShow(show.showId)}>
              <strong>{show.title}</strong>
              <span className="quietWords">{words.whenOf(show)}</span>
              <span>{words.gathering(show)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
