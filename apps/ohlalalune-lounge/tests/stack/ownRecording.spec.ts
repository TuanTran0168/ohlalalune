import { type Browser, expect, type Page, test } from "@playwright/test";

import { filmVideo } from "./localStack";
import { openOffice, schedule, slipOf } from "./office";

// The Chromium that comes with Playwright cannot play H.264. What guests use can.
test.use({ channel: process.platform === "win32" ? "msedge" : "chrome" });

const SECONDS = 24;
const MINUTE = 60_000;
/** Time for two guests to sit down before the curtain opens. */
const NOTICE = 20_000;
const PROCESSING_TIMEOUT = 90_000;

async function sitDown(browser: Browser, showId: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/shows/${showId}`);
  await page.getByLabel("Tên của bạn").fill(name);
  await page.getByRole("button", { name: "Vào thẳng" }).click();
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  return page;
}

const videoTime = (page: Page) =>
  page.evaluate(() => {
    const video = document.querySelector<HTMLVideoElement>("video[src]");
    return video && !video.paused ? video.currentTime : 0;
  });

test("a manager uploads a video and two guests watch it", async ({ browser, request }, info) => {
  test.setTimeout(6 * MINUTE);
  const song = `Bài thử ${Date.now()}`;
  const title = `Đêm của ${song}`;
  const picture = (page: Page, name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 75 });
  const file = { name: "thu.mkv", mimeType: "video/x-matroska", buffer: filmVideo(SECONDS) };
  const office = await openOffice(browser);

  await test.step("the video is uploaded in parts and prepared", async () => {
    const parts: string[] = [];
    office.on("response", (response) => {
      if (response.request().method() === "PUT") parts.push(`${response.status()}`);
    });
    await office.getByRole("tab", { name: "Bản thu" }).click();
    await office.getByLabel("File video hoặc âm thanh").setInputFiles(file);
    await office.getByLabel("Tên bài").fill(song);
    await office.getByLabel("Người trình bày").fill("Máy phát thử");
    await office.getByLabel("Vì sao được dùng bản này").fill("Hình thử tự tạo");
    await office.getByLabel("Tôi có quyền", { exact: false }).check();
    await office.getByRole("button", { name: "Tải lên" }).click();
    const slip = office.getByRole("article", { name: song });
    await expect(slip.getByText("Sẵn sàng")).toBeVisible({ timeout: PROCESSING_TIMEOUT });
    expect(parts.length).toBeGreaterThan(1);
    expect(new Set(parts)).toEqual(new Set(["200"]));
    const address = await slip.locator("video").getAttribute("src");
    const middle = await request.get(address ?? "", { headers: { Range: "bytes=1000-1999" } });
    expect(middle.status()).toBe(206);
    expect((await middle.body()).length).toBe(1_000);
    await picture(office, "recordings");
  });

  const showId = await test.step("an evening is made of it", async () => {
    await office.getByRole("tab", { name: "Soạn chương trình" }).click();
    await office.getByLabel("Tên đêm diễn").fill(title);
    await office.getByLabel("Thêm bài").selectOption({ label: `${song}, Máy phát thử` });
    await office.getByRole("button", { name: "Thêm", exact: true }).click();
    await office.getByLabel("Thêm bài").selectOption({ label: "Khúc ballad khuya" });
    await office.getByRole("button", { name: "Thêm", exact: true }).click();
    await picture(office, "composer");
    await office.getByRole("button", { name: /^Lưu 2 bài/ }).click();
    await expect(office.getByRole("article", { name: title })).toBeVisible();
    await office.getByRole("tab", { name: "Đêm diễn" }).click();
    return schedule(office, { title, startsAtMilliseconds: Math.ceil((Date.now() + NOTICE) / MINUTE) * MINUTE });
  });

  await test.step("two guests see the same moment", async () => {
    const [an, binh] = await Promise.all([sitDown(browser, showId, "An"), sitDown(browser, showId, "Bình")]);
    await expect(an.getByRole("heading", { name: song })).toBeVisible({ timeout: 2 * MINUTE });
    await expect.poll(() => videoTime(an), { timeout: 30_000 }).toBeGreaterThan(8);
    const [first, second] = await Promise.all([videoTime(an), videoTime(binh)]);
    info.annotations.push({ type: "drift", description: `${((first - second) * 1000).toFixed(0)} ms` });
    expect(Math.abs(first - second)).toBeLessThan(0.3);
    await picture(an, "video");
  });

  await test.step("what is on stage cannot be thrown away", async () => {
    await office.getByRole("tab", { name: "Bản thu" }).click();
    await expect(office.getByRole("article", { name: song }).getByText("Đang có chương trình", { exact: false })).toBeVisible();
  });

  await test.step("everything can be put away afterwards", async () => {
    await office.getByRole("tab", { name: "Đêm diễn" }).click();
    await slipOf(office, showId).getByRole("button", { name: "Hủy đêm diễn" }).click();
    await slipOf(office, showId)
      .getByRole("button", { name: /Bấm lần nữa/ })
      .click({ delay: 600 });
    await office.getByRole("tab", { name: "Soạn chương trình" }).click();
    const programme = office.getByRole("article", { name: title });
    await programme.getByRole("button", { name: "Xóa chương trình" }).click();
    await programme.getByRole("button", { name: "Bấm lần nữa để xóa" }).click({ delay: 600 });
    await office.getByRole("tab", { name: "Bản thu" }).click();
    const recording = office.getByRole("article", { name: song });
    await recording.getByRole("button", { name: "Xóa" }).click();
    await recording.getByRole("button", { name: "Bấm lần nữa để xóa hẳn" }).click({ delay: 600 });
    await expect(recording).toHaveCount(0);
  });
});
