import type { MetadataRoute } from "next";

import { text } from "@/text/vi";

const NIGHT = "#12060a";

/** Lets the lounge stand on a home screen, which iPhones ask for before they show any notice. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${text.siteName}: ${text.tagline.toLowerCase()}`,
    short_name: text.siteName,
    description: text.description,
    lang: "vi",
    start_url: "/",
    display: "standalone",
    background_color: NIGHT,
    theme_color: NIGHT,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // Nothing that matters is near the edge, so the same picture may be cut round.
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
