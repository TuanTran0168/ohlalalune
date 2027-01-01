"use client";

import Link from "next/link";
import { useState } from "react";

import { director } from "@/api/director";
import { useAttempt } from "@/components/common/useAttempt";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.lettersOff;

/** Behind the "#", where browsers keep it to themselves. */
const codeOfLink = () => location.hash.slice(1);

/** Where the last line of every letter leads. It works in any browser, also without a session. */
export function LettersOff() {
  const [isDone, setIsDone] = useState(false);
  const { attempt, isBusy, problem } = useAttempt((error) => (codeOfLink() ? explain(error) : words.incomplete));
  const turnOff = () =>
    attempt(async () => {
      if (!codeOfLink()) throw new Error("the link is not complete");
      await director.cancelMail(codeOfLink());
      setIsDone(true);
    });
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{words.title}</h1>
      </header>
      <section>
        <p role="status">{isDone ? words.done : words.intro}</p>
        {problem && <p role="alert">{problem}</p>}
        <div className="choices">
          {!isDone && (
            <button className="primary" type="button" disabled={isBusy} onClick={() => void turnOff()}>
              {words.turnOff}
            </button>
          )}
          <Link className="button" href="/">
            {text.ticket.backHome}
          </Link>
        </div>
      </section>
    </main>
  );
}
