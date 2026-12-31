import type { Metadata } from "next";

import { InvitedVisit } from "@/components/room/InvitedVisit";

/** An invitation is for a few friends, not for search engines. */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "origin" };

export default async function Page({ params }: { params: Promise<{ inviteCode: string }> }) {
  const { inviteCode } = await params;
  return <InvitedVisit inviteCode={inviteCode} />;
}
