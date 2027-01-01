import type { Metadata } from "next";

import { StubCollection } from "@/components/my/StubCollection";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.home.ticketStubs };

export default function Page() {
  return <StubCollection />;
}
