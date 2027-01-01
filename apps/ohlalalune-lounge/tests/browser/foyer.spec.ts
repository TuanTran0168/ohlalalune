import { expect, type Page, test } from "@playwright/test";

import { goIn, listed, openEvening, SHOW_ID } from "./pretendedBackend";

const ALWAYS_OPEN = { mode: "loop", doorsOpenAtMilliseconds: 0, startsAtMilliseconds: 0 } as const;
const WINDOW = listed("window", "Phòng trong cửa sổ", { ...ALWAYS_OPEN, genreKeys: ["jazz", "ballad"] });
const JAZZ = listed("jazz", "Hầm nhạc jazz", {
  ...ALWAYS_OPEN,
  sceneryKey: "jazz_cellar",
  genreKeys: ["jazz"],
  currentSongTitle: "Đèn khuya",
});
const FOLK = listed("folk", "Hiên nhà dân ca", { ...ALWAYS_OPEN, sceneryKey: "lantern_porch", genreKeys: ["folk", "waltz"] });
const EVENING = listed("evening", "Đêm bến trăng", { ticketPricePoints: 30, ticketsRemaining: 4, genreKeys: ["ballad"] });
const CALENDAR = [[WINDOW, JAZZ, FOLK, EVENING]];

const SMALLEST_TARGET = 44;
const card = (page: Page, title: string) => page.getByRole("article").filter({ hasText: title });
const isAsWideAsTheWindow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("a guest finds a room by the kind of music", async ({ page }, info) => {
  await openEvening(page, { calendar: CALENDAR });
  await page.goto("/");
  await expect(card(page, JAZZ.title)).toContainText("Jazz");
  await expect(card(page, FOLK.title)).toContainText("Dân ca · Valse");
  // It is in the window already.
  await expect(card(page, WINDOW.title)).toHaveCount(0);
  await page.screenshot({ path: `test-results/foyer-${info.project.name}.png`, fullPage: true });

  const filter = page.getByRole("group", { name: "Lọc theo dòng nhạc" });
  await filter.getByRole("button", { name: "Jazz" }).click();
  await expect(filter.getByRole("button", { name: "Jazz" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article").getByRole("heading")).toHaveText([WINDOW.title, JAZZ.title]);
  await expect(page.getByText("Chưa có đêm diễn nào có dòng nhạc này.")).toBeVisible();

  await filter.getByRole("button", { name: "Ballad" }).click();
  await expect(page.getByRole("article").getByRole("heading")).toHaveText([WINDOW.title, EVENING.title]);

  await filter.getByRole("button", { name: "Tất cả" }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
  expect(await isAsWideAsTheWindow(page)).toBe(true);
});

test("a short calendar needs no filter", async ({ page }) => {
  await openEvening(page, { calendar: [[WINDOW, JAZZ, FOLK]] });
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("group", { name: "Lọc theo dòng nhạc" })).toHaveCount(0);
});

test("the whole card leads inside, and its other buttons still work", async ({ page }) => {
  await openEvening(page, { calendar: CALENDAR });
  await page.goto("/");
  const calendarLink = card(page, EVENING.title).getByRole("link", { name: "Thêm vào lịch" });
  await calendarLink.scrollIntoViewIfNeeded();
  // What lies on top at its middle is the link itself, not the card.
  expect(
    await calendarLink.evaluate((link) => {
      const { height, left, top, width } = link.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === link;
    }),
  ).toBe(true);
  await card(page, JAZZ.title)
    .locator("canvas")
    .click({ position: { x: 20, y: 20 }, force: true });
  await expect(page).toHaveURL(/\/shows\/jazz$/);
});

test("three rooms take no more than a phone's height", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await openEvening(page, { calendar: CALENDAR });
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(3);
  await page.screenshot({ path: "test-results/foyer-360.png", fullPage: true });
  const heights = await page
    .getByRole("article")
    .evaluateAll((cards) => cards.map((each) => each.getBoundingClientRect().height));
  expect(heights.reduce((sum, height) => sum + height)).toBeLessThanOrEqual(720);
});

test("everything a guest owns is one press away, on every page outside the rooms", async ({ page }, info) => {
  await openEvening(page, { calendar: CALENDAR });
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Đi tới" });
  for (const [name, address] of [
    ["Cuống vé", "/ticket-stubs"],
    ["Yêu thích", "/favourite-songs"],
    ["Ví", "/wallet"],
    ["Thông báo", "/notices"],
    ["Trang chủ", "/"],
  ] as const) {
    const link = navigation.getByRole("link", { name, exact: true });
    const box = await link.boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0), name).toBeGreaterThanOrEqual(SMALLEST_TARGET);
    await link.click();
    await expect(page).toHaveURL(address);
    await expect(link).toHaveAttribute("aria-current", "page");
    expect(await isAsWideAsTheWindow(page), name).toBe(true);
    if (address === "/wallet") await page.screenshot({ path: `test-results/wallet-${info.project.name}.png` });
  }
  await page.goto(`/shows/${SHOW_ID}`);
  await goIn(page);
  await expect(navigation).toHaveCount(0);
});

test("the last words of a page are not under the bar of a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openEvening(page, { calendar: CALENDAR });
  await page.goto("/");
  const last = page.getByRole("link", { name: "Riêng tư và điều khoản" });
  await expect(page.getByRole("article")).toHaveCount(3);
  const spaceAboveTheBar = async () => {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const [end, bar] = [await last.boundingBox(), await page.getByRole("navigation", { name: "Đi tới" }).boundingBox()];
    return (bar?.y ?? 0) - (end?.y ?? 0) - (end?.height ?? 0);
  };
  await expect.poll(spaceAboveTheBar).toBeGreaterThanOrEqual(0);
});
