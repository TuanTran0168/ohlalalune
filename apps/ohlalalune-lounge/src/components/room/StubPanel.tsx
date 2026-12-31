"use client";

import { useEffect, useState } from "react";

import { director, type TicketStub } from "@/api/director";
import { StubPaper } from "@/components/common/StubPaper";
import { text } from "@/text/vi";

/** What was heard reaches the Director a moment after the last song. */
const ASK_AGAIN_EVERY = 5_000;

export function StubPanel({ showId }: { showId: string }) {
  const [stub, setStub] = useState<TicketStub | null>(null);
  useEffect(() => {
    const ask = () =>
      director
        .listTicketStubs()
        .then(({ ticketStubs }) => setStub(ticketStubs.find((candidate) => candidate.showId === showId) ?? null))
        .catch(() => {});
    void ask();
    const timer = setInterval(ask, ASK_AGAIN_EVERY);
    return () => clearInterval(timer);
  }, [showId]);
  return stub ? <StubPaper stub={stub} /> : <p>{text.stub.nothingYet}</p>;
}
