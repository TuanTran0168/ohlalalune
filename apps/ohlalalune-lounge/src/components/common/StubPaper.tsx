import Link from "next/link";

import type { TicketStub } from "@/api/director";
import { nameOfScenery } from "@/stage/sceneries/names";
import { formatDate, formatTime } from "@/text/format";
import { text } from "@/text/vi";

export function StubPaper({ stub }: { stub: TicketStub }) {
  const { chairNumber, songs, startsAtMilliseconds, tableNumber } = stub;
  return (
    <article className="stub" style={{ borderTopColor: stub.accentColor }}>
      <h3>{stub.showTitle}</h3>
      <p>
        {formatDate(startsAtMilliseconds)}, {formatTime(startsAtMilliseconds)}
        <br />
        {nameOfScenery(stub.sceneryKey)}
        {tableNumber && chairNumber ? `. ${text.stub.seat(tableNumber, chairNumber)}` : ""}
      </p>
      <p>{text.stub.heard}</p>
      <ol>
        {songs.map((song) => (
          <li key={`${song.title}/${song.artist}`}>
            {song.title} <small>{song.artist}</small>
          </li>
        ))}
      </ol>
      {stub.isRemembered && <Link href={`/memories/${stub.showId}`}>{text.memory.title}</Link>}
    </article>
  );
}
