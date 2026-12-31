"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, RefusedError, type TicketStub } from "@/api/director";
import { StubPaper } from "@/components/common/StubPaper";
import { text } from "@/text/vi";

export function StubCollection() {
  const [stubs, setStubs] = useState<TicketStub[] | null>(null);
  const [isUnavailable, setIsUnavailable] = useState(false);
  useEffect(() => {
    director
      .listTicketStubs()
      .then(({ ticketStubs }) => setStubs(ticketStubs))
      .catch((error: unknown) => {
        // Somebody who never came in has no session, and so no stubs.
        if (error instanceof RefusedError && error.status === 401) setStubs([]);
        else setIsUnavailable(true);
      });
  }, []);
  return (
    <main className="page">
      <header className="pageHeader">
        <h1>{text.stub.collection}</h1>
        <p>
          <Link className="wayBack" href="/">
            {text.siteName}
          </Link>
        </p>
      </header>
      {isUnavailable && <p role="alert">{text.stub.unavailable}</p>}
      {stubs?.length === 0 && (
        <section>
          <p>{text.stub.none}</p>
          <div className="choices">
            <Link className="button primary" href="/">
              {text.stub.goListen}
            </Link>
          </div>
        </section>
      )}
      <div className="stubs">
        {stubs?.map((stub) => (
          <StubPaper key={stub.showId} stub={stub} />
        ))}
      </div>
    </main>
  );
}
