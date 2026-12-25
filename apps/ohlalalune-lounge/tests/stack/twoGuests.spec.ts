import { type Browser, expect, type Page, test } from "@playwright/test";

import { stageManager } from "./localStack";

const TITLE = "Đêm thử hai khách";
const PROGRAMME = "/workspace/apps/ohlalalune-lounge/tests/stack/evening.yaml";

interface ListedShow {
  showId: string;
  title: string;
  startsAtMilliseconds: number;
}

async function arrive(browser: Browser, name: string, path: string, problems: string[]): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${name}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && message.location().url.startsWith("http://localhost"))
      problems.push(`${name}: ${message.text()}`);
  });
  await page.goto(path);
  await page.getByLabel("Tên của bạn").fill(name);
  await page.getByRole("button", { name: "Vào thẳng" }).click();
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  return page;
}

const action = (page: Page, name: string) => page.locator(".actions").getByRole("button", { name });
const videoTime = (page: Page) =>
  page
    .frameLocator(".screen iframe")
    .locator("video")
    .evaluate((video: HTMLVideoElement) => video.currentTime);

test("two guests spend a whole evening together", async ({ browser, request }, info) => {
  stageManager("import-programme", "--starts-in", "30s", PROGRAMME);
  const newest = async (): Promise<ListedShow | undefined> => {
    const { shows } = (await (await request.get("/api/v1/shows")).json()) as { shows: ListedShow[] };
    return shows
      .filter(({ startsAtMilliseconds, title }) => title === TITLE && startsAtMilliseconds > Date.now())
      .sort((a, b) => b.startsAtMilliseconds - a.startsAtMilliseconds)[0];
  };
  // Each Director keeps the calendar for a moment.
  await expect.poll(async () => (await newest()) !== undefined).toBe(true);
  const show = await newest();
  if (!show) throw new Error("the evening is not listed");
  const picture = (page: Page, name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 75 });
  const problems: string[] = [];

  const an = await arrive(browser, "An", `/shows/${show.showId}`, problems);
  await action(an, "Bàn").click();
  await an.getByRole("button", { name: "Gần sân khấu" }).click();
  await expect(an.getByRole("button", { name: "Chép link mời" })).toBeVisible();
  const inviteCode = await an.evaluate(() => {
    const key = Object.keys(localStorage).find((candidate) => candidate.includes("invite."));
    return key && localStorage.getItem(key);
  });
  const binh = await arrive(browser, "Bình", `/tables/${String(inviteCode).replaceAll('"', "")}`, problems);

  await test.step("they see each other at the table", async () => {
    await expect(an.locator(".chairs").getByText("Bình")).toBeVisible();
    await action(binh, "Bàn").click();
    await expect(binh.locator(".chairs").getByText("An")).toBeVisible();
    await action(an, "Cụng ly").click();
    await expect(binh.getByText("An cụng ly với cả bàn")).toBeVisible();
  });

  await test.step("they talk", async () => {
    for (const page of [an, binh]) await page.getByRole("button", { name: "Vào voice của bàn" }).click();
    await expect(binh.getByRole("button", { name: "Giữ để nói" })).toBeVisible();
    await an.getByRole("button", { name: "Giữ để nói" }).hover();
    await an.mouse.down();
    await expect(binh.getByText("An đang nói")).toBeVisible();
    await picture(binh, "voice");
    await an.mouse.up();
    await expect(binh.getByText("An đang nói")).toBeHidden();
  });

  await test.step("they ask for a song", async () => {
    await action(binh, "Xin bài").click();
    await binh.getByRole("button", { name: "Xin bài này" }).click();
    await expect(binh.getByText("Bạn đã xin bài này")).toBeVisible();
  });

  await test.step("they watch the same moment of the video", async () => {
    await expect(binh.getByRole("heading", { name: "Video thử" })).toBeVisible({ timeout: 40_000 });
    await expect.poll(() => videoTime(an).catch(() => 0), { timeout: 15_000 }).toBeGreaterThan(30);
    await an.waitForTimeout(5_000);
    const [first, second] = await Promise.all([videoTime(an), videoTime(binh)]);
    const expected = 30 + (Date.now() - show.startsAtMilliseconds) / 1_000;
    info.annotations.push({
      type: "drift",
      description: `${((first - second) * 1000).toFixed(0)} ms, video ${first}, since start ${expected}`,
    });
    expect(Math.abs(first - second)).toBeLessThan(1);
    await picture(an, "video");
  });

  await test.step("they chat", async () => {
    await action(an, "Trò chuyện").click();
    await action(binh, "Trò chuyện").click();
    await an.getByPlaceholder("Nhắn vài lời…").fill("Chào Bình nha");
    await an.getByRole("button", { name: "Gửi" }).click();
    await expect(binh.getByText("Chào Bình nha")).toBeVisible();
    await picture(binh, "chat");
  });

  await test.step("the requested song is played", async () => {
    await expect(an.getByRole("heading", { name: "Bài khách xin" })).toBeVisible({ timeout: 40_000 });
    await picture(an, "requested");
  });

  await test.step("both ask for one more song, and the singer comes back", async () => {
    await expect(an.getByText("Cảm ơn bạn đã ngồi lại.")).toBeVisible({ timeout: 25_000 });
    for (const page of [an, binh]) await action(page, "Hát nữa đi!").click();
    await expect(binh.getByText(/100% phòng đang xin hát thêm/)).toBeVisible();
    await picture(binh, "encore");
    await expect(an.getByRole("heading", { name: "Bài hát thêm" })).toBeVisible({ timeout: 25_000 });
    await expect(action(an, "Hát nữa đi!")).toHaveCount(0);
  });

  await test.step("they keep a ticket stub", async () => {
    // Handed out by itself when the show is over.
    await expect(action(an, "Cuống vé")).toBeVisible({ timeout: 45_000 });
    await expect(an.getByRole("complementary").getByText("Bài khách xin")).toBeVisible();
    await picture(an, "stub");
    await an.goto("/ticket-stubs");
    await expect(an.getByText(TITLE)).toBeVisible();
  });

  await test.step("the evening is lived through again, with its applause", async () => {
    const stub = an.locator("article").filter({ hasText: "Bài khách xin" }).first();
    await stub.getByRole("link", { name: "Nghe lại đêm này" }).click();
    await an.getByRole("button", { name: "Ngồi lại bàn cũ" }).click();
    const curve = an.getByRole("slider");
    await expect(curve).toBeVisible();
    const { moments } = (await (await an.request.get(`/api/v1/shows/${show.showId}/memory`)).json()) as {
      moments: { atMilliseconds: number; pulse: { gestures: { encore?: { share: number } } } }[];
    };
    const asked = moments.find(({ pulse }) => (pulse.gestures.encore?.share ?? 0) >= 0.5);
    expect(asked, "what the room did was remembered").toBeDefined();
    // The goodbye after it takes 20 s, and the song 12 s. The slider goes in whole seconds.
    const seconds = Math.floor(Number(await curve.getAttribute("max")) / 1_000) - 25;
    await curve.fill(String(seconds * 1_000));
    await expect(an.getByRole("heading", { name: "Bài hát thêm" })).toBeVisible();
    await picture(an, "memory");
  });
  expect(problems).toEqual([]);
});
