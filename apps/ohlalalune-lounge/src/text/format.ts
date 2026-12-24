import { RefusedError } from "@/api/director";

import { text } from "./vi";

const LOCALE = "vi-VN";

/** Times are always shown in the guest's own time zone. */
export const formatTime = (milliseconds: number) =>
  new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" }).format(milliseconds);

export function formatDate(milliseconds: number): string {
  const date = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "numeric", year: "numeric" }).format(
    milliseconds,
  );
  return date.charAt(0).toUpperCase() + date.slice(1);
}

/** What an `<input type="datetime-local">` works with: local time, no zone. */
export function toLocalInput(milliseconds: number): string {
  const date = new Date(milliseconds);
  return new Date(milliseconds - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function formatTimeZone(): string {
  const parts = new Intl.DateTimeFormat(LOCALE, { timeZoneName: "short" }).formatToParts();
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

export const explain = (error: unknown): string =>
  (error instanceof RefusedError ? text.problems[error.code] : undefined) ?? text.problems.other ?? "";
