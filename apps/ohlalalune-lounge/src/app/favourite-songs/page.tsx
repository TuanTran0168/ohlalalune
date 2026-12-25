import type { Metadata } from "next";

import { FavouriteSongsPage } from "@/components/FavouriteSongsPage";
import { text } from "@/text/vi";

export const metadata: Metadata = { title: text.favourites.title };

export default function Page() {
  return <FavouriteSongsPage />;
}
