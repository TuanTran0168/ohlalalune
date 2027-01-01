"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { text } from "@/text/vi";

const words = text.mySongs;
const TABS = [
  { href: "/favourite-songs", label: words.favourites },
  { href: "/listening-diary", label: words.diary },
];

/** The songs a guest chose, and those they only heard. */
export function SongTabs() {
  const path = usePathname();
  return (
    <nav className="songTabs" aria-label={words.label}>
      {TABS.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
