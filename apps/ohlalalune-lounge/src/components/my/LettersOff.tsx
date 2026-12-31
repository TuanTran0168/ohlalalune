"use client";

import Link from "next/link";
import { useState } from "react";

import { director } from "@/api/director";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

const words = text.lettersOff;

/** Where the last line of every letter leads. It works in any browser, also without a session. */
export function LettersOff() {
  const [isDone, setIsDone] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const turnOff = async () => {
    setIsBusy(true);
    setProblem(null);
    // Behind the "#", where browsers keep it to themselves.
    const code = location.hash.slice(1);
    try {
      if (!code) throw new Error("the link is not complete");
      await director.cancelMail(code);
      setIsDone(true);
    } catch (error) {
      setProblem(code ? explain(error) : words.incomplete);
    }
    setIsBusy(false);
  };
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
