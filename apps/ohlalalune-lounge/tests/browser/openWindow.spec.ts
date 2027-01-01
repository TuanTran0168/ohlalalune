import { expect, test } from "@playwright/test";

import type { ShowSummary } from "@/api/director";

import { goIn, openEvening, SHOW_ID, YOUTUBE_SONG } from "./pretendedBackend";

const SONG_LENGTH = 90_000;
/** After this the large title gives the stage back to the singer. */
const TITLE_SHOWN_FOR = 7_000;

const show = (details: Partial<ShowSummary>): ShowSummary => ({
  showId: SHOW_ID,
  title: "Phòng trà mở suốt đêm",
  mode: "loop",
  sceneryKey: "moonlit_wharf",
  accentColor: "#ffb56b",
  doorsOpenAtMilliseconds: 0,
  startsAtMilliseconds: 0,
  durationMilliseconds: SONG_LENGTH,
  songTitles: ["Điệu bolero dưới trăng"],
  genreKeys: ["bolero"],
  ...details,
});
const song = () => ({
  segmentId: "song",
  kind: "song" as const,
  performanceId: "youtube",
  stagingMode: "big_screen" as const,
  startsAtMilliseconds: Date.now() - 30_000,
  endsAtMilliseconds: Date.now() + SONG_LENGTH,
});

test("the front page looks into the room that plays now", async ({ page }) => {
  const evening = show({ showId: "evening", title: "Đêm nhung đỏ", mode: "once", sceneryKey: "velvet_room" });
  const backend = await openEvening(page, {
    mode: "loop",
    sceneryKey: "moonlit_wharf",
    current: song(),
    calendar: [[show({}), show({ showId: "second", title: "Hầm nhạc jazz", sceneryKey: "jazz_cellar" }), evening]],
  });
  await page.goto("/");
  const front = page.getByRole("banner");
  await expect(front.getByRole("heading", { name: YOUTUBE_SONG.title })).toBeVisible();
  await expect(front).toContainText("Phòng trà mở suốt đêm · Bến trăng");
  // Looking is free: nobody is counted, and no player starts.
  expect(backend.connections).toBe(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  const isPainted = (selector: string) =>
    page.locator(selector).evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height / 2).data ?? [];
      return new Set(pixels).size > 50;
    });
  await expect.poll(() => isPainted(".openWindow canvas")).toBe(true);
  const card = page.getByRole("article").filter({ hasText: "Hầm nhạc jazz" });
  await card.scrollIntoViewIfNeeded();
  await expect.poll(() => isPainted('article:has-text("Hầm nhạc jazz") canvas')).toBe(true);
  // The room in the window is not listed a second time.
  await expect(page.getByRole("article")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await front.getByRole("link", { name: "Vào nghe ngay: Phòng trà mở suốt đêm" }).click();
  await expect(page).toHaveURL(`/shows/${SHOW_ID}`);
});

test("a window that is hidden while the page is left does not fail", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await openEvening(page, { mode: "loop", sceneryKey: "moonlit_wharf", current: song(), calendar: [[show({})]] });
  await page.goto("/");
  const canvas = page.locator(".openWindow canvas");
  const sizeOf = () => canvas.evaluate((element: HTMLCanvasElement) => element.width);
  await expect(canvas).toBeVisible();
  const size = await sizeOf();
  for (const display of ["none", ""]) {
    await canvas.evaluate((element, value) => (element.style.display = value), display);
    // The size is told after the next picture.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  expect(failures).toEqual([]);
  expect(await sizeOf()).toBe(size);
});

test("without an open room the front page keeps its name and its evenings", async ({ page }) => {
  await openEvening(page, { calendar: [[show({ title: "Đêm nhung đỏ", mode: "once" })]] });
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Ohlalalune" })).toBeVisible();
  await expect(page.locator(".openWindow canvas")).toHaveCount(0);
});

test("the name of the song stays after its announcement", async ({ page }) => {
  await page.clock.install();
  await openEvening(page, { current: { ...song(), performanceId: "house", stagingMode: "singer_solo" } });
  await goIn(page);
  const small = page.locator(".caption.inHeader");
  await expect(page.locator(".caption").first()).toContainText("Điệu bolero dưới trăng");
  await expect(small).toHaveCount(0);
  await page.clock.runFor(TITLE_SHOWN_FOR + 1_000);
  await expect(small).toContainText("Điệu bolero dưới trăng");
  // The line begins where the song is, not at its start.
  const reached = await small
    .locator(".songProgress > span")
    .evaluate((line) => new DOMMatrix(getComputedStyle(line).transform).a);
  expect(reached).toBeGreaterThan(0.2);
  expect(reached).toBeLessThan(0.6);
  const [title, status] = await Promise.all([small.boundingBox(), page.locator(".status").boundingBox()]);
  expect((title?.x ?? 0) + (title?.width ?? 0)).toBeLessThanOrEqual(status?.x ?? 0);
});
