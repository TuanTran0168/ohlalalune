import type { Metadata } from "next";

import { LettersOff } from "@/components/my/LettersOff";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.lettersOff.title };

export default function Page() {
  return <LettersOff />;
}
