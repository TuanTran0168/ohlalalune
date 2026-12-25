import { expect, type Page, test } from "@playwright/test";

import type { Gathering, HouseStatistics, ShowStatistics, ShowStatisticsReport } from "../../src/api/staff";
import { openEvening } from "./pretendedBackend";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Friday 20:00 in Vietnam. */
const EVENING = Date.UTC(2026, 11, 25, 13);
const DAYS = 90;

const gathering = (hours: number, people: number): Gathering => ({
  listenedMilliseconds: hours * HOUR,
  largestAudience: people,
  applauseMilliseconds: hours * 20_000,
  flowers: people * 2,
  messages: people * 7,
});
const evening: ShowStatistics = {
  ...gathering(38, 46),
  showId: "evening",
  title: "Đêm trên bến trăng, cùng những người bạn ở xa",
  mode: "once",
  status: "finished",
  startsAtMilliseconds: EVENING,
  sceneryKey: "moonlit_wharf",
  guests: 58,
  ticketsSold: 51,
};
const room: ShowStatistics = {
  ...evening,
  ...gathering(120, 12),
  showId: "room",
  title: "Phòng trà mở suốt đêm",
  mode: "loop",
  status: "scheduled",
  guests: 0,
  ticketsSold: 0,
};
const songs = ["Trăng trên bến vắng", "Mưa đêm phố cũ", "Người về từ biển"];

const house = (days: number): HouseStatistics => ({
  sinceAtMilliseconds: EVENING - days * DAY,
  untilAtMilliseconds: EVENING,
  totals: {
    ...gathering(412, 46),
    evenings: 9,
    guests: 214,
    returningGuests: 61,
    ticketsSold: 180,
    points: 21_600,
    vnd: 3_450_000,
  },
  before: { ...gathering(330, 46), evenings: 11, guests: 0, returningGuests: 0, ticketsSold: 90, points: 0, vnd: 0 },
  days: Array.from({ length: days }, (_, day) => ({
    ...gathering(day % 7 === 5 ? 38 : 3 + (day % 5), 4 + (day % 9)),
    dayAtMilliseconds: EVENING - 20 * HOUR - (days - 1 - day) * DAY,
  })),
  hours: Array.from({ length: 168 }, (_, slot) => {
    const [weekday, hour] = [Math.floor(slot / 24), slot % 24];
    return { weekday, hour, averageAudience: hour < 8 ? 0 : (weekday === 5 ? 1.4 : 0.6) * Math.max(0, 6 - Math.abs(hour - 21)) };
  }),
  songs: songs.map((title, place) => ({
    ...gathering(60 - place * 22, 30),
    songKey: `song:${place}`,
    title,
    artist: "Ban nhạc phòng trà",
    shows: 4 - place,
    likedBy: 17 - place * 5,
  })),
  shows: [room, evening],
});

const report = (show: ShowStatistics): ShowStatisticsReport => ({
  sinceAtMilliseconds: EVENING,
  untilAtMilliseconds: EVENING + 0.75 * HOUR,
  stepMilliseconds: 30_000,
  show,
  curve: Array.from({ length: 90 }, (_, step) => ({
    atMilliseconds: EVENING + step * 30_000,
    audience: Math.round(46 * Math.sin((Math.PI * (step + 6)) / 100)),
    applause: step % 15 === 14 ? 0.8 : 0.05,
    messages: (step * 7) % 13,
  })),
  songs: songs.map((title, place) => ({
    ...gathering(12 - place, 40 + place),
    performanceId: title,
    title,
    artist: "Ban nhạc phòng trà",
    guests: 50,
    ...(show.mode === "once" && { startsAtMilliseconds: EVENING + place * 900_000 }),
  })),
  highlights: [
    { kind: "fullest", atMilliseconds: EVENING + 1_320_000, value: 46, songTitle: "Mưa đêm phố cũ" },
    { kind: "chattiest", atMilliseconds: EVENING + 60_000, value: 24 },
  ],
  requests: [{ title: "Người về từ biển", guests: 19 }],
  changes: [{ kind: "encore_added", atMilliseconds: EVENING + 2_400_000 }],
});

async function openStatistics(page: Page) {
  await openEvening(page, {});
  const asked: string[] = [];
  await page.route("**/api/v1/staff/session", (route) =>
    route.fulfill({ json: { username: "lan", role: "manager", permissions: ["view_house"] } }),
  );
  await page.route("**/api/v1/staff/statistics?*", (route) => {
    const days = new URL(route.request().url()).searchParams.get("days") ?? "";
    asked.push(days);
    return route.fulfill({ json: house(Number(days)) });
  });
  for (const show of [room, evening]) {
    await page.route(`**/api/v1/staff/shows/${show.showId}/statistics`, (route) => route.fulfill({ json: report(show) }));
  }
  await page.goto("/admin#statistics");
  await expect(page.getByRole("heading", { name: "Từng ngày" })).toBeVisible();
  return asked;
}

const picture = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/statistics-${name}-${test.info().project.name}.png`, fullPage: true });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("the house is read at a glance, by hand and with the keyboard", async ({ page }) => {
  const asked = await openStatistics(page);
  await expect(page.getByText("61 người nghe từ hai đêm · kỳ trước chưa có")).toBeVisible();
  await expect(page.getByText("tăng 25% so với kỳ trước").first()).toBeVisible();
  await expect(page.getByText("Đông nhất là thứ sáu lúc 21 giờ, trung bình 8,4 người")).toBeVisible();
  await picture(page, "house");
  expect(await fits(page)).toBe(true);

  await page.getByText("90 ngày qua").click();
  await expect(page.locator(".columns span")).toHaveCount(DAYS);
  expect(asked).toEqual(["30", "90"]);
  const days = page.getByRole("slider");
  await expect(days).toHaveAttribute("aria-valuetext", /nghe 38 giờ, đông nhất 12 người, 84 tin nhắn/);
  await days.press("ArrowLeft");
  await expect(days).toHaveAttribute("aria-valuetext", /nghe 6 giờ/);
  // Every column is reached by pointing anywhere above it.
  const plot = (await page.locator(".plotArea").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await page.mouse.click(plot.x + plot.width * (5.5 / DAYS), plot.y + 5);
  await expect(page.locator(".statistics [role=status]").first()).toContainText("nghe 38 giờ");
  await page.getByText("Xem bằng bảng số").click();
  await expect(page.getByRole("row").filter({ hasText: "38 giờ" }).first()).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test("an evening is read from beginning to end and can be relived", async ({ page }) => {
  await openStatistics(page);
  await page.getByRole("button", { name: /Đêm trên bến trăng/ }).click();
  await expect(page.getByText("Đông nhất, 46 người cùng nghe.")).toBeVisible();
  await expect(page.getByText("Diễn thêm một bài vì khách gọi")).toBeVisible();
  const course = page.getByRole("slider");
  await course.press("Home");
  await expect(course).toHaveAttribute("aria-valuetext", /bài “Trăng trên bến vắng”/);
  await expect(page.locator(".crosshair")).toHaveCount(3);
  await picture(page, "evening");
  expect(await fits(page)).toBe(true);
  await expect(page.getByRole("link", { name: "Xem lại đêm này" })).toHaveAttribute("href", "/admin/memories/evening");
  await page.getByRole("button", { name: "Về thống kê chung" }).click();

  await page.getByRole("button", { name: /Phòng trà mở suốt đêm/ }).click();
  await expect(page.getByRole("heading", { name: "Các bài đã phát trong 24 giờ qua" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem lại đêm này" })).toHaveCount(0);
});

test("the staff relives an evening without having been there", async ({ page }) => {
  await openEvening(page, {});
  await page.route("**/api/v1/staff/shows/gone/memory", (route) =>
    route.fulfill({ status: 404, json: { code: "show_not_found", message: "" } }),
  );
  await page.goto("/admin/memories/gone");
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Thống kê" })).toHaveAttribute("href", "/admin#statistics");
});
