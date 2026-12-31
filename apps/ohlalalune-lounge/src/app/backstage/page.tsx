import type { Metadata } from "next";

import { BackstageBoard } from "@/components/home/BackstageBoard";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.home.backstage };

export default function Page() {
  return <BackstageBoard />;
}
