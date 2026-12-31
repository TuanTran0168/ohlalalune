import type { ChatEntry } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import { coveredBy, goIn, GUEST_ID, openEvening, type PretendedBackend } from "./pretendedBackend";

const MINUTE = 60_000;
const line = (page: Page) => page.locator(".murmur");
const chatButton = (page: Page) => page.locator(".action", { hasText: "Trò chuyện" });

let count = 0;
const say = (backend: PretendedBackend, words: string, details: Partial<ChatEntry> = {}) => {
  count += 1;
  const now = Date.now();
  backend.send({
    type: "chat_message",
    serverTimeMilliseconds: now,
    data: {
      chatMessageId: `m${count}`,
      scope: "area",
      guestId: "b",
      displayName: "Bình",
      text: words,
      sentAtMilliseconds: now,
      ...details,
    },
  });
};

test("a guest with a closed chat notices that somebody speaks", async ({ page }, info) => {
  const backend = await openEvening(page);
  await goIn(page);
  say(backend, "Chào cả nhà, mình nghe từ Đà Lạt nè, trời đang mưa mà lạnh lắm luôn đó");
  await expect(line(page)).toContainText("BìnhChào cả nhà");
  await expect(page.getByRole("button", { name: "Trò chuyện, 1 tin chưa đọc" })).toBeVisible();
  expect((await line(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/murmur-${info.project.name}.png` });

  // The next words wait their turn, and only the newest of them are shown.
  say(backend, "Một");
  say(backend, "Hai");
  say(backend, "Lời của chính mình", { guestId: GUEST_ID, displayName: "An" });
  await expect(line(page)).toContainText("Chào cả nhà");
  await expect(line(page)).toContainText("Hai", { timeout: 6_000 });
  await expect(chatButton(page).locator(".news")).toHaveText("3");

  await line(page).click();
  await expect(page.getByRole("complementary", { name: "Trò chuyện" })).toContainText("Một");
  await expect(chatButton(page).locator(".news")).toHaveCount(0);
  await expect(page.locator(".chat strong").last()).toHaveText("Bạn");
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(line(page)).toHaveCount(0);
  await expect(chatButton(page).locator(".news")).toHaveCount(0);
});

test("the line of new words can be turned off, and stays off", async ({ page }, info) => {
  const backend = await openEvening(page);
  await goIn(page);
  await chatButton(page).click();
  await page.screenshot({ path: `test-results/chat-empty-${info.project.name}.png` });
  await page.getByLabel("Hiện tin mới khi đóng").uncheck();
  await page.getByRole("button", { name: "Đóng" }).click();
  say(backend, "Có ai không");
  await expect(chatButton(page).locator(".news")).toHaveText("1");
  await expect(line(page)).toHaveCount(0);
  await page.reload();
  await goIn(page);
  await chatButton(page).click();
  await expect(page.getByLabel("Hiện tin mới khi đóng")).not.toBeChecked();
});

test("a guest breaks the silence with one press", async ({ page }) => {
  const backend = await openEvening(page);
  await goIn(page);
  await chatButton(page).click();
  await page.getByRole("button", { name: "Chào cả nhà!" }).click();
  await expect.poll(() => backend.messages("chat_message")[0]?.data).toMatchObject({ scope: "area", text: "Chào cả nhà!" });
  say(backend, "Chào cả nhà!", { guestId: GUEST_ID, displayName: "An" });
  // Whoever has spoken needs no help any more.
  await expect(page.locator(".openers")).toHaveCount(0);
});

for (const [width, height] of [
  [1280, 720],
  [360, 720],
  [360, 560],
  [740, 360],
  [1000, 480],
] as const) {
  test(`new words never cover the player at ${width} by ${height}`, async ({ page }, info) => {
    test.skip(info.project.name === "phone", "the size is what matters");
    await page.setViewportSize({ width, height });
    const now = Date.now();
    const backend = await openEvening(page, {
      current: {
        segmentId: "song",
        kind: "song",
        performanceId: "youtube",
        stagingMode: "big_screen",
        startsAtMilliseconds: now,
        endsAtMilliseconds: now + 4 * MINUTE,
      },
    });
    await goIn(page);
    await expect(page.locator(".screen iframe")).toBeVisible();
    say(backend, "Bài này hay quá");
    await expect(chatButton(page).locator(".news")).toHaveText("1");
    await page.waitForTimeout(400);
    expect(await coveredBy(page)).toEqual([]);
  });
}
