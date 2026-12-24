"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { director, type Table } from "@/api/director";
import { explain } from "@/text/format";
import { text } from "@/text/vi";

import { ShowVisit } from "./ShowVisit";

export function InvitedVisit({ inviteCode }: { inviteCode: string }) {
  const [invitation, setInvitation] = useState<Table | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    director
      .readInvitation(inviteCode)
      .then(setInvitation)
      .catch((error: unknown) => setProblem(explain(error)));
  }, [inviteCode]);

  if (invitation) return <ShowVisit showId={invitation.showId} invitation={invitation} />;
  return (
    <main className="page">
      <p role="status">{problem ?? text.ticket.loading}</p>
      {problem && (
        <p>
          <Link href="/">{text.ticket.backHome}</Link>
        </p>
      )}
    </main>
  );
}
