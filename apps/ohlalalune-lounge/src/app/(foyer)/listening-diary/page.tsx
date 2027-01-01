import type { Metadata } from "next";

import { ListeningDiaryPage } from "@/components/my/ListeningDiaryPage";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.diary.title };

export default function Page() {
  return <ListeningDiaryPage />;
}
