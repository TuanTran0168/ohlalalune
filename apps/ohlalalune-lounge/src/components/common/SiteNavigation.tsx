"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { director } from "@/api/director";
import { countUnseen } from "@/live/noticeBoard";
import { text } from "@/text/vi";

import { Icon, type IconName } from "./Icon";
import { NewsCount } from "./NewsCount";

const words = text.navigation;
const NOTICES = "/notices";
/** `within` is a page that is reached from this one. */
const PLACES: { href: string; icon: IconName; label: string; within?: string }[] = [
  { href: "/", icon: "home", label: words.home },
  { href: "/ticket-stubs", icon: "stub", label: words.stubs },
  { href: "/favourite-songs", icon: "favourite", label: words.favourites, within: "/listening-diary" },
  { href: "/wallet", icon: "wallet", label: words.wallet },
  { href: NOTICES, icon: "notices", label: words.notices },
];
const REFRESH_EVERY = 60_000;

/** The way to everything a guest owns: at the top of a wide window, within reach of the thumb on a phone. */
export function SiteNavigation() {
  const path = usePathname();
  const unseen = useUnseenNotices(path);
  return (
    <nav className="siteNavigation" aria-label={words.label}>
      <ul>
        {PLACES.map(({ href, icon, label, within }) => {
          const newsCount = href === NOTICES ? unseen : 0;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={path === href ? "page" : path === within ? "true" : undefined}
                aria-label={newsCount > 0 ? `${label}, ${words.unseen(newsCount)}` : undefined}
              >
                <Icon name={icon} />
                {label}
                <NewsCount count={newsCount} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function useUnseenNotices(path: string): number {
  const [unseen, setUnseen] = useState(0);
  const isReading = path === NOTICES;
  useEffect(() => {
    // Opening that page is seeing them.
    if (isReading) return () => setUnseen(0);
    let isGone = false;
    const ask = () =>
      director.listNotices().then(
        ({ notices }) => !isGone && setUnseen(countUnseen(notices)),
        // Whoever never came in has no notices.
        () => {},
      );
    void ask();
    const timer = setInterval(ask, REFRESH_EVERY);
    return () => {
      isGone = true;
      clearInterval(timer);
    };
  }, [isReading]);
  return isReading ? 0 : unseen;
}
