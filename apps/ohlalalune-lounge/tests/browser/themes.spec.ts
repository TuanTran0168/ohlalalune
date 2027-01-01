import { type CueSegment, THEMES } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import type { ThemeChange } from "@/api/director";
import type { Wardrobe } from "@/api/staff";

import { goIn, listed, openEvening, SHOW_ID } from "./pretendedBackend";

const MINUTE = 60_000;
const SETTLES = 1_200;

const newSong = (): CueSegment => ({
  segmentId: "next",
  kind: "song",
  performanceId: "house",
  stagingMode: "singer_solo",
  startsAtMilliseconds: Date.now(),
  endsAtMilliseconds: Date.now() + MINUTE,
});
const LONG_AGO: ThemeChange = { startsAtMilliseconds: Date.now() - 60 * MINUTE };
const colorOf = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeOfRoom = (page: Page) => page.locator(".visit");

for (const { key: themeKey } of THEMES.slice(1)) {
  test(`the whole house wears ${themeKey}`, async ({ page }) => {
    const themes: ThemeChange[] = [];
    await openEvening(page, { calendar: [[listed("one", "Đêm nhạc xưa")]], themes });
    await page.goto("/");
    await expect(page.locator(".foyer")).toHaveAttribute("data-theme", "lounge_night");
    const usual = await colorOf(page);
    themes.push({ ...LONG_AGO, themeKey });
    await page.reload();
    await expect(page.locator(".foyer")).toHaveAttribute("data-theme", themeKey);
    expect(await colorOf(page)).not.toBe(usual);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.waitForTimeout(SETTLES);
    await page.screenshot({ path: `test-results/theme-${themeKey}-home-${test.info().project.name}.png`, fullPage: true });
  });

  test(`a room changes to ${themeKey} with the next song`, async ({ page }) => {
    // It starts while the song that is on is still sung.
    const backend = await openEvening(page, {
      themes: [{ showId: SHOW_ID, themeKey, startsAtMilliseconds: Date.now() }],
    });
    await goIn(page);
    await expect(themeOfRoom(page)).toHaveAttribute("data-theme", "lounge_night");
    backend.change(newSong());
    await expect(themeOfRoom(page)).toHaveAttribute("data-theme", themeKey);
    await page.waitForTimeout(2 * SETTLES);
    await page.screenshot({ path: `test-results/theme-${themeKey}-room-${test.info().project.name}.png` });
  });
}

const buttonLight = (page: Page) =>
  page.locator(".visit").evaluate((visit) => getComputedStyle(visit).getPropertyValue("--candle").trim());

/** A darker lamp is made a little lighter, so that small words can be read in its colour. */
for (const [sceneryKey, accentColor, light] of [
  ["neon_club", "#b18cff", "rgba(195,166,255,1.000)"],
  ["rainy_rooftop", "#8fd3ff", "rgba(143,211,255,1.000)"],
  ["sunset_terrace", "#ff9a7a", "rgba(255,159,129,1.000)"],
] as const) {
  test(`the buttons take the light of the lamps in ${sceneryKey}`, async ({ page }) => {
    await openEvening(page, { sceneryKey, scene: { accentColor }, current: newSong() });
    await goIn(page);
    await expect.poll(() => buttonLight(page)).toBe(light);
    await page.getByRole("button", { name: "Bật đèn" }).click();
    await page.waitForTimeout(2 * SETTLES);
    await page.screenshot({ path: `test-results/lamps-${sceneryKey}-${test.info().project.name}.png` });
  });
}

test("a theme with colours of its own keeps them in every room", async ({ page }) => {
  await openEvening(page, { sceneryKey: "neon_club", themes: [{ ...LONG_AGO, themeKey: "lacquer" }] });
  await goIn(page);
  await expect.poll(() => buttonLight(page)).toBe("#e0ae55");
});

test("a page that is too old for a theme keeps the usual one", async ({ page }) => {
  await openEvening(page, { themes: [{ ...LONG_AGO, themeKey: "from_the_future" }] });
  await page.goto("/");
  await expect(page.locator(".foyer")).toHaveAttribute("data-theme", "lounge_night");
});

test("without an answer there is the usual theme", async ({ page }) => {
  await openEvening(page, {});
  await page.route("**/api/v1/themes", (route) => route.fulfill({ status: 503, json: { code: "busy", message: "" } }));
  await goIn(page);
  await expect(themeOfRoom(page)).toHaveAttribute("data-theme", "lounge_night");
});

test("the staff tries a theme on, chooses it, and gives one room another", async ({ page }) => {
  const wardrobe: Omit<Wardrobe, "serverTimeMilliseconds"> = {
    switches: [
      { themeKey: "lounge_night", isOn: true },
      { themeKey: "lacquer", isOn: true },
    ],
    changes: [],
  };
  await openEvening(page, {});
  const answer = (path: string, json: unknown) => page.route(`**/api/v1/staff/${path}`, (route) => route.fulfill({ json }));
  await answer("session", { username: "lan", role: "manager", permissions: ["view_house", "decorate_house"] });
  await answer("shows", { serverTimeMilliseconds: Date.now(), shows: [] });
  const jazz = { showId: "jazz", title: "Hầm nhạc jazz", songCount: 3, roundMilliseconds: MINUTE, companySeats: 0, queue: [] };
  await answer("rooms", { rooms: [jazz], offersCompany: false });
  await page.route("**/api/v1/staff/themes", (route) =>
    route.fulfill({ json: { serverTimeMilliseconds: Date.now(), ...wardrobe } }),
  );
  await page.route("**/api/v1/staff/themes/*", (route) => {
    const sent = route.request().postDataJSON() as Partial<ThemeChange> & { isOn?: boolean };
    if (sent.isOn !== undefined) {
      wardrobe.switches[1] = { themeKey: "lacquer", isOn: sent.isOn };
      return route.fulfill({ status: 204 });
    }
    const startsAtMilliseconds = Date.now() + 10 * MINUTE;
    wardrobe.changes.push({ ...sent, startsAtMilliseconds });
    return route.fulfill({ json: { startsAtMilliseconds } });
  });
  await page.goto("/admin");
  await page.getByRole("tab", { name: "Theme" }).click();
  const [usual, lacquer] = ["Đêm phòng trà", "Sơn mài"].map((name) => page.getByRole("article", { name }));
  await expect(usual as NonNullable<typeof usual>).toContainText("Đang dùng");

  await page.getByRole("button", { name: "Xem thử Sơn mài" }).click();
  await page.getByLabel("Sơn mài ở").selectOption("moonlit_wharf");
  await page.screenshot({ path: `test-results/theme-office-${test.info().project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Đóng" }).click();

  await page.getByRole("button", { name: "Dùng theme Sơn mài" }).click();
  await expect(lacquer as NonNullable<typeof lacquer>).toContainText("Đổi từ");
  await page.getByLabel("Hầm nhạc jazz").selectOption("lounge_night");
  await expect
    .poll(() => wardrobe.changes.map(({ showId, themeKey }) => [showId, themeKey]))
    .toEqual([
      [undefined, "lacquer"],
      ["jazz", "lounge_night"],
    ]);
  await page.getByRole("switch", { name: "Cho chọn theme Sơn mài" }).click();
  await expect(page.getByLabel("Hầm nhạc jazz").locator("option")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
