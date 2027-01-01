import { expect, type Page, test } from "@playwright/test";

import { goIn, listed, openEvening, SHOW_ID } from "./pretendedBackend";

const ALWAYS_OPEN = { mode: "loop", doorsOpenAtMilliseconds: 0, startsAtMilliseconds: 0 } as const;
const NOW_ON = { doorsOpenAtMilliseconds: 0, startsAtMilliseconds: 0 };
const JAZZ = listed("jazz", "Jazz khuya", { ...ALWAYS_OPEN, currentSongTitle: "Đèn khuya" });
const TICKETED = listed("ticketed", "Đêm có vé", { ...NOW_ON, ticketPricePoints: 30, ticketsRemaining: 0 });
const TOMORROW = listed("tomorrow", "Đêm mai", { ticketPricePoints: 30, ticketsRemaining: 4 });
const SOMEONE_ELSES = listed("not-mine", "Đêm phải mua vé", { ...NOW_ON, ticketPricePoints: 30, ticketsRemaining: 4 });
const THIS_ROOM = listed(SHOW_ID, "Đêm thử giọng", NOW_ON);

const fitsTheScreen = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("a guest walks from one room into the next without tearing a ticket again", async ({ page }, info) => {
  const backend = await openEvening(page, {
    calendar: [[JAZZ, THIS_ROOM, TICKETED, SOMEONE_ELSES]],
    tickets: [TICKETED, TOMORROW],
  });
  await goIn(page);
  await page.getByRole("button", { name: "Phòng", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "Phòng khác" });
  await expect(panel.getByRole("listitem")).toHaveText([/^Đêm có vé/, /^Đêm mai.*Mở cửa lúc/, /^Jazz khuyaĐang phát: Đèn khuya/]);
  // A closed door has no button, and a room without a ticket is not on offer.
  await expect(panel.getByRole("button", { name: "Sang phòng" })).toHaveCount(2);
  for (const button of await panel.getByRole("button").all()) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  }
  expect(await fitsTheScreen(page)).toBe(true);
  await page.screenshot({ path: `test-results/other-rooms-${info.project.name}.png` });

  await panel.getByRole("button", { name: "Sang phòng Đêm có vé" }).click();
  await expect(page).toHaveURL(/\/shows\/ticketed$/);
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  expect(backend.requests).toContain("POST /shows/ticketed/admissions");

  // Whoever comes with a link starts at the door.
  await page.reload();
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();
});

test("a room whose music follows the hour tells what comes next", async ({ page }, info) => {
  const now = Date.now();
  const dayParts = [
    { theme: "Khuya jazz", sceneryKey: "jazz_cellar", startsAtMilliseconds: now - 600_000 },
    { theme: "Sáng dân ca", sceneryKey: "cloud_garden", startsAtMilliseconds: now + 7_200_000 },
  ] as const;
  const here = listed(SHOW_ID, "Phòng theo giờ", { ...ALWAYS_OPEN, currentSongTitle: "Đèn khuya", dayParts: [...dayParts] });
  const song = { performanceId: "house", title: "Đèn khuya", startsAtMilliseconds: now, endsAtMilliseconds: now + 60_000 };
  await openEvening(page, {
    calendar: [[here]],
    mode: "loop",
    theme: "Khuya jazz",
    setList: { songs: [song], dayParts: [...dayParts] },
    current: { segmentId: "pause", kind: "interlude", startsAtMilliseconds: now, endsAtMilliseconds: now + 60_000 },
  });
  await goIn(page);
  await expect(page.getByRole("heading", { name: "Khuya jazz" })).toBeVisible();
  await page.getByRole("button", { name: "Bài hát" }).click();
  const today = page.getByRole("region", { name: "Hôm nay ở phòng này" });
  await expect(today.getByRole("listitem")).toHaveText(["Bây giờKhuya jazz", /^\d\d:\d\dSáng dân ca$/]);
  await page.screenshot({ path: `test-results/today-${info.project.name}.png` });

  await page.goto("/");
  await expect(page.getByText("Sáng dân ca")).toBeVisible();
});

test("the home page starts with the tickets a guest holds and shows the whole calendar", async ({ page }, info) => {
  const later = Array.from({ length: 3 }, (_, number) => listed(`later-${number}`, `Đêm xa ${number}`));
  await openEvening(page, { calendar: [[JAZZ, TICKETED, SOMEONE_ELSES], later], tickets: [TICKETED] });
  await page.goto("/");
  const own = page.locator("section", { has: page.getByRole("heading", { name: "Vé của bạn" }) });
  await expect(own.getByRole("article")).toHaveCount(1);
  await expect(own.getByRole("link", { name: "Vào bằng vé của bạn" })).toHaveAttribute("href", "/shows/ticketed");
  await expect(page.getByRole("heading", { name: "Đêm có vé" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /^Đêm xa/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Xem thêm đêm diễn" }).click();
  await expect(page.getByRole("heading", { name: /^Đêm xa/ })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Xem thêm đêm diễn" })).toHaveCount(0);
  expect(await fitsTheScreen(page)).toBe(true);
  await page.screenshot({ path: `test-results/home-${info.project.name}.png`, fullPage: true });
});
