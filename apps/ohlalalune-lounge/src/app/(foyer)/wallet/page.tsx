import type { Metadata } from "next";

import { WalletPage } from "@/components/my/WalletPage";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.wallet.title };

export default function Page() {
  return <WalletPage />;
}
