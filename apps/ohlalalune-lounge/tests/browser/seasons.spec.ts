import { expect, test } from "@playwright/test";

import type { Season, ShowSummary } from "@/api/director";
import type { SeasonSwitch } from "@/api/staff";

import { goIn, openEvening } from "./pretendedBackend";

const DAY = 86_400_000;
const ROOM_SETTLES = 1_500;
const lasts = (seasonKey: Season["seasonKey"], fromDay: number, untilDay: number): Season => ({
  seasonKey,
  startsAtMilliseconds: Date.now() + fromDay * DAY,
  endsAtMilliseconds: Date.now() + untilDay * DAY,
});
const evening = (title: string, inDays: number): ShowSummary => ({
  showId: title,
  title,
  mode: "once",
  sceneryKey: "velvet_room",
  accentColor: "#ffb56b",
  doorsOpenAtMilliseconds: Date.now() + inDays * DAY,
  startsAtMilliseconds: Date.now() + inDays * DAY,
  durationMilliseconds: 600_000,
  songTitles: [],
  genreKeys: [],
});

test("the front page greets the season, and each evening shows its own", async ({ page }) => {
  const calendar = [["Đêm Giáng sinh", 1] as const, ["Đêm thường", 20] as const, ["Đêm Tết", 40] as const];
  await openEvening(page, {
    calendar: [calendar.map(([title, inDays]) => evening(title, inDays))],
    seasons: [lasts("christmas", -5, 5), lasts("tet", 35, 50)],
  });
  await page.goto("/");
  await expect(page.getByRole("banner")).toContainText("Giáng sinh an lành");
  const picture = (title: string) =>
    page.locator(`article:has-text("${title}") canvas`).evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  for (const [title] of calendar) await page.getByRole("heading", { name: title }).scrollIntoViewIfNeeded();
  // The same room three times, and only the decorations differ.
  await expect.poll(async () => new Set(await Promise.all(calendar.map(([title]) => picture(title)))).size).toBe(3);
});

test("a room is decorated", async ({ page }) => {
  await openEvening(page, { sceneryKey: "pine_hill", seasons: [lasts("christmas", -5, 5)] });
  await goIn(page);
  await page.waitForTimeout(ROOM_SETTLES);
  await page.screenshot({ path: `test-results/season-${test.info().project.name}.png` });
});

test("without the calendar it is an ordinary day", async ({ page }) => {
  await openEvening(page, {});
  await page.route("**/api/v1/seasons", (route) => route.fulfill({ status: 503, json: { code: "busy", message: "" } }));
  await goIn(page);
  await expect(page.locator("canvas")).toBeVisible();
});

test("the staff turns a season off and sees what each looks like", async ({ page }) => {
  const switches: SeasonSwitch[] = [
    { ...lasts("christmas", -5, 5), isOn: true },
    { ...lasts("tet", 35, 50), isOn: true },
    { ...lasts("valentine", 52, 54), isOn: true },
    { ...lasts("womens_day", 60, 68), isOn: true },
    { ...lasts("summer", 150, 210), isOn: true },
    { ...lasts("mid_autumn", 250, 262), isOn: true },
    { ...lasts("halloween", 290, 300), isOn: true },
    { ...lasts("daisies", 305, 330), isOn: true },
  ];
  await openEvening(page, {});
  await page.route("**/api/v1/staff/session", (route) =>
    route.fulfill({ json: { username: "lan", role: "manager", permissions: ["view_house", "decorate_house"] } }),
  );
  await page.route("**/api/v1/staff/shows", (route) =>
    route.fulfill({ json: { serverTimeMilliseconds: Date.now(), shows: [] } }),
  );
  await page.route("**/api/v1/staff/season-switches", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { switches } });
    const changed = route.request().postDataJSON() as Pick<SeasonSwitch, "seasonKey" | "isOn">;
    Object.assign(switches.find(({ seasonKey }) => seasonKey === changed.seasonKey) ?? {}, changed);
    return route.fulfill({ status: 204 });
  });
  await page.goto("/admin");
  await page.getByRole("tab", { name: "Theo mùa" }).click();
  const tet = page.getByRole("switch", { name: "Trang trí Tết" });
  await expect(tet).toBeChecked();
  expect(await tet.boundingBox()).toMatchObject({ width: 44, height: 26 });
  await tet.click();
  await expect(tet).not.toBeChecked();
  expect(switches.map(({ isOn }) => isOn)).toEqual(switches.map(({ seasonKey }) => seasonKey !== "tet"));
  await expect(page.locator(".office canvas")).toHaveCount(switches.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/season-switches-${test.info().project.name}.png`, fullPage: true });
});
