import Link from "next/link";
import { useCallback, useState } from "react";

import { house, type ShowStatisticsReport } from "@/api/staff";
import { formatDuration, formatTime } from "@/text/format";
import { houseText } from "@/text/house";

import { Line, niceMaximum, Plot, type Reading } from "./charts";
import { Figures } from "./Figures";
import { useFresh } from "./useHouse";

const words = houseText.statistics;
const REFRESH_EVERY = 30_000;
const FULL_PERCENT = 100;

/** One evening from beginning to end, or the last 24 hours of a music room. */
export function ShowReport({ onBack, onSignedOut, showId }: { showId: string; onBack(): void; onSignedOut(): void }) {
  const read = useCallback(() => house.readShowStatistics(showId), [showId]);
  const { answer, isUnavailable } = useFresh(read, REFRESH_EVERY, onSignedOut);
  return (
    <div className="statistics">
      <p>
        <button className="wayBack" type="button" onClick={onBack}>
          {words.allShows}
        </button>
      </p>
      {isUnavailable && <p role="alert">{houseText.unavailable}</p>}
      {!answer && !isUnavailable && <p role="status">{words.loading}</p>}
      {answer && <Report report={answer} />}
    </div>
  );
}

function Report({ report }: { report: ShowStatisticsReport }) {
  const { changes, highlights, requests, show, songs } = report;
  const isEvening = show.mode === "once";
  return (
    <>
      <header className="reportHeader">
        <div>
          <h2>{show.title}</h2>
          <p className="quietWords">{words.whenOf(show)}</p>
        </div>
        {isEvening && show.status === "finished" && (
          <Link className="button" href={`/admin/memories/${encodeURIComponent(show.showId)}`}>
            {words.review}
          </Link>
        )}
      </header>
      <Figures
        figures={[
          { name: words.figures.listenedMilliseconds, value: formatDuration(show.listenedMilliseconds) },
          { name: words.figures.largestAudience, value: words.people(show.largestAudience) },
          ...(isEvening ? [{ name: words.figures.guests, value: words.people(show.guests) }] : []),
          ...(show.ticketsSold > 0 ? [{ name: words.figures.ticketsSold, value: words.count(show.ticketsSold) }] : []),
          { name: words.figures.messages, value: words.count(show.messages) },
          { name: words.figures.applauseMilliseconds, value: formatDuration(show.applauseMilliseconds) },
          { name: words.figures.flowers, value: words.count(show.flowers) },
        ]}
      />
      {highlights.length > 0 && (
        <section>
          <h2>{words.highlights}</h2>
          <ul className="highlights">
            {highlights.map(({ atMilliseconds, kind, songTitle, value }) => (
              <li key={kind}>
                <time dateTime={new Date(atMilliseconds).toISOString()}>{formatTime(atMilliseconds)}</time>
                <p>
                  {words.highlight[kind](value)}
                  {songTitle && <span className="quietWords"> {words.during(songTitle)}</span>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Course report={report} />
      <section>
        <h2>{isEvening ? words.playedSongs : words.playedInRoom}</h2>
        {songs.length === 0 && <p>{words.empty}</p>}
        {songs.length > 0 && (
          <div className="wideTable">
            <table>
              <thead>
                <tr>
                  {(isEvening ? words.eveningColumns : words.roomColumns).map((name) => (
                    <th key={name} scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {songs.map((song) => (
                  <tr key={song.performanceId}>
                    {isEvening && <td>{song.startsAtMilliseconds && formatTime(song.startsAtMilliseconds)}</td>}
                    <th scope="row">
                      {song.title} <span className="quietWords">{song.artist}</span>
                    </th>
                    {isEvening && <td>{words.count(song.guests)}</td>}
                    <td>{formatDuration(song.listenedMilliseconds)}</td>
                    <td>{words.count(song.largestAudience)}</td>
                    <td>{formatDuration(song.applauseMilliseconds)}</td>
                    <td>{words.count(song.flowers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {requests.length > 0 && (
        <section>
          <h2>{words.requests}</h2>
          <ol className="ranking">
            {requests.map(({ guests, title }) => (
              <li key={title}>
                <strong>{title}</strong>
                <p>{words.people(guests)}</p>
                <span className="bar" style={{ width: `${(guests / (requests[0]?.guests ?? guests)) * FULL_PERCENT}%` }} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {changes.length > 0 && (
        <section>
          <h2>{words.changes}</h2>
          <ul className="highlights">
            {changes.map(({ atMilliseconds, kind }) => (
              <li key={`${atMilliseconds}/${kind}`}>
                <time dateTime={new Date(atMilliseconds).toISOString()}>{formatTime(atMilliseconds)}</time>
                <p>{words.change[kind]}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Three measures with a scale of their own, read together at one moment. */
function Course({ report }: { report: ShowStatisticsReport }) {
  const { curve, songs, sinceAtMilliseconds, stepMilliseconds } = report;
  const [index, setIndex] = useState<number | null>(null);
  const first = curve[0];
  if (!first) return <p>{words.notYet}</p>;
  const chosen = curve[index ?? curve.length - 1] ?? first;
  const length = curve.length * stepMilliseconds;
  const starts = songs.flatMap(({ startsAtMilliseconds }) => startsAtMilliseconds ?? []);
  const song = songs.findLast(
    ({ startsAtMilliseconds }) =>
      startsAtMilliseconds !== undefined && startsAtMilliseconds < chosen.atMilliseconds + stepMilliseconds,
  );
  const reading: Reading = { count: curve.length, index, onIndex: setIndex };
  const audience = curve.map((point) => point.audience);
  const messages = curve.map((point) => point.messages);
  const described = words.moment(formatTime(chosen.atMilliseconds), chosen, song?.title);
  return (
    <section>
      <h2>{words.course}</h2>
      <p role="status">{described}</p>
      <Plot title={words.audience} maximum={words.count(niceMaximum(audience))} reading={reading} valueText={described}>
        <Line
          values={audience}
          maximum={niceMaximum(audience)}
          marks={starts.map((at) => (at - sinceAtMilliseconds) / length).filter((share) => share > 0 && share < 1)}
        />
      </Plot>
      <Plot title={words.applause} maximum={words.wholeRoom} reading={reading}>
        <Line values={curve.map(({ applause }) => applause)} maximum={1} />
      </Plot>
      <Plot
        title={words.messagesEvery(formatDuration(stepMilliseconds))}
        maximum={words.count(niceMaximum(messages))}
        reading={reading}
      >
        <Line values={messages} maximum={niceMaximum(messages)} />
      </Plot>
      <p className="plotEnds">
        <span>{formatTime(sinceAtMilliseconds)}</span>
        <span>{formatTime(sinceAtMilliseconds + length)}</span>
      </p>
    </section>
  );
}
