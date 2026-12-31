import type { Metadata } from "next";

import { FavouriteSongsPage } from "@/components/my/FavouriteSongsPage";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.favourites.title };

export default function Page() {
  return <FavouriteSongsPage />;
}
