"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, type Notice } from "@/api/director";
import { formatDate, formatTime } from "@/text/format";
import { text } from "@/text/vi";

import { MailboxForm } from "./MailboxForm";
import { PushChoice } from "./PushChoice";

const words = text.notices;

export function NoticesPage() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  useEffect(() => {
    let isGone = false;
    const read = async () => {
      try {
        const answer = await director.listNotices();
        if (isGone) return;
        setNotices(answer.notices);
        // They stay marked as new on this page, and are old everywhere else.
        if (answer.notices.some((notice) => !notice.isSeen)) await director.markNoticesSeen();
      } catch {
        if (!isGone) setIsUnavailable(true);
      }
    };
    void read();
    return () => {
      isGone = true;
    };
  }, []);
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
        <p>
          <Link className="wayBack" href="/">
            {text.siteName}
          </Link>
        </p>
      </header>
      <section>
        {!notices && <p role="status">{isUnavailable ? words.unavailable : words.loading}</p>}
        {notices?.length === 0 && <p>{words.none}</p>}
        {notices && notices.length > 0 && (
          <ol className="notices">
            {notices.map((notice) => (
              <li key={notice.noticeId} data-new={!notice.isSeen}>
                <p>
                  {!notice.isSeen && <span className="tag">{words.isNew} </span>}
                  {words.sentences[notice.kind](notice.showTitle, whenOf(notice.startsAtMilliseconds), notice.songTitle)}
                </p>
                <p className="noticeFoot">
                  <time dateTime={new Date(notice.createdAtMilliseconds).toISOString()}>
                    {whenOf(notice.createdAtMilliseconds)}
                  </time>
                  {notice.kind !== "evening_cancelled" && (
                    <Link href={`/shows/${notice.showId}`}>{words.actions[notice.kind]}</Link>
                  )}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
      <PushChoice />
      <MailboxForm />
    </main>
  );
}

const whenOf = (milliseconds: number) => `${formatTime(milliseconds)}, ${formatDate(milliseconds)}`;
