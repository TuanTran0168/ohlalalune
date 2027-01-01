import type { Metadata } from "next";

import { NoticesPage } from "@/components/my/NoticesPage";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.notices.title };

export default function Page() {
  return <NoticesPage />;
}
