"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { type Backstage, director } from "@/api/director";
import { text } from "@/text/vi";

const REFRESH_EVERY = 3_000;
const words = text.backstage;
const whole = (value: number) => Math.round(value).toLocaleString("vi-VN");

/** Real numbers from the running system; no guest can be recognised in them. */
export function BackstageBoard() {
  const [board, setBoard] = useState<Backstage | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  useEffect(() => {
    const ask = () =>
      director
        .readBackstage()
        .then((fresh) => {
          setBoard(fresh);
          setIsUnavailable(false);
        })
        .catch(() => setIsUnavailable(true));
    void ask();
    const timer = setInterval(ask, REFRESH_EVERY);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{text.home.backstage}</h1>
        <p>{words.intro}</p>
        <p>
          <Link className="wayBack" href="/">
            {text.siteName}
          </Link>
        </p>
      </header>
      {isUnavailable && <p role="alert">{words.unavailable}</p>}
      {board && (
        <>
          <section>
            <h2>{words.realtime}</h2>
            {!board.isRealtimeKnown && <p>{words.realtimeUnknown}</p>}
            <div className="scroller">
              <table className="measurements">
                <thead>
                  <tr>
                    <th>{words.instance}</th>
                    <th>{words.connections}</th>
                    <th>{words.messages}</th>
                    <th>{words.drift}</th>
                    <th>{words.load}</th>
                  </tr>
                </thead>
                <tbody>
                  {board.realtimeServers.map((server) => (
                    <tr key={server.instanceId}>
                      <td>{server.instanceId}</td>
                      <td>{whole(server.connections)}</td>
                      <td>{whole(server.messagesPerSecond)}</td>
                      <td>{whole(server.driftP95Milliseconds)} ms</td>
                      <td>{words.loadLevels[server.loadLevel] ?? server.loadLevel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h2>{words.shows}</h2>
            <div className="scroller">
              <table className="measurements">
                <thead>
                  <tr>
                    <th>{words.show}</th>
                    <th>{words.revision}</th>
                    <th>{words.conductor}</th>
                  </tr>
                </thead>
                <tbody>
                  {board.shows.map((show) => (
                    <tr key={show.showId}>
                      <td>{show.title}</td>
                      <td>{show.revision}</td>
                      <td>{show.conductedBy || words.nobody}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section>
            <h2>{words.director}</h2>
            <div className="scroller">
              <table className="measurements">
                <tbody>
                  <tr>
                    <th scope="row">{words.answeredBy}</th>
                    <td>{board.directorInstance}</td>
                  </tr>
                  <tr>
                    <th scope="row">{words.outbox}</th>
                    <td>{whole(board.outboxBacklog)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{words.oldest}</th>
                    <td>{whole(board.oldestUnsentMilliseconds)} ms</td>
                  </tr>
                  <tr>
                    <th scope="row">{words.database}</th>
                    <td>{board.databaseLatencyMilliseconds.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ms</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
