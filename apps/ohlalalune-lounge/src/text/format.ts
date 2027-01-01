import { GENRES } from "@ohlalalune/contracts";

import { RefusedError, type SongHearing } from "@/api/director";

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

const DAY = 24 * 60 * 60_000;

/** A day of the guest, in the words they would use themselves. */
export function nameOfDay(milliseconds: number, now: number): string {
  const day = formatDate(milliseconds);
  if (day === formatDate(now)) return text.days.today;
  return day === formatDate(now - DAY) ? text.days.yesterday : day;
}

/** Where and when a song can be heard. */
export function describeHearing({ atMilliseconds, mode, showTitle }: SongHearing): string {
  if (atMilliseconds <= Date.now()) return text.hearings.onStage(showTitle);
  const at = formatTime(atMilliseconds);
  return mode === "loop"
    ? text.hearings.inRoom(showTitle, at)
    : text.hearings.inEvening(showTitle, `${at}, ${formatDate(atMilliseconds)}`);
}

/** The hour, with the day in front unless it is today. */
export function formatMoment(milliseconds: number, now: number): string {
  const day = (moment: number) => new Date(moment).toDateString();
  if (day(milliseconds) === day(now)) return formatTime(milliseconds);
  return `${new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "numeric" }).format(milliseconds)}, ${formatTime(milliseconds)}`;
}

/** Minutes and seconds, like on the back of a record. */
export function formatLength(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1_000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The kinds of music are named in the contracts, like the places. */
export const nameOfGenre = (key?: string): string => GENRES.find((genre) => genre.key === key)?.name ?? "";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Roughly how long, for what nobody measures in seconds. */
export function formatSpan(milliseconds: number): string {
  if (milliseconds < HOUR) return `${Math.max(1, Math.round(milliseconds / MINUTE))} phút`;
  return `${(milliseconds / HOUR).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} giờ`;
}

const SECOND = 1_000;

/** Like `formatSpan`, for lengths that may be nothing or a few seconds. */
export const formatDuration = (milliseconds: number): string =>
  milliseconds < MINUTE ? `${Math.round(milliseconds / SECOND)} giây` : formatSpan(milliseconds);

/** A day of the house, which is where its evenings happen, not where the reader is. */
export const formatHouseDay = (milliseconds: number): string =>
  new Intl.DateTimeFormat(LOCALE, { timeZone: "Asia/Ho_Chi_Minh", weekday: "short", day: "numeric", month: "numeric" }).format(
    milliseconds,
  );

const MEGABYTE = 1_000_000;
const GIGABYTE = 1_000_000_000;

export function formatBytes(bytes: number): string {
  const [unit, name] = bytes >= GIGABYTE ? [GIGABYTE, "GB"] : [MEGABYTE, "MB"];
  return `${(bytes / unit).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} ${name}`;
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

/** Whether a guest may mean this name: accents and capitals are often left out. */
export const isNameLike = (name: string, searched: string): boolean =>
  withoutAccents(name).includes(withoutAccents(searched.trim()));

const withoutAccents = (words: string): string =>
  words
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d");
