import { type Browser, expect, type Page, test } from "@playwright/test";

import { openOffice } from "./office";

const MINUTE = 60_000;

interface CurrentSegment {
  segmentId: string;
  kind: string;
  startsAtMilliseconds: number;
  performanceId?: string;
}

async function sitDown(browser: Browser, showId: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/shows/${showId}`);
  await page.getByLabel("Tên của bạn").fill(name);
  await page.getByRole("button", { name: "Vào thẳng" }).click();
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  return page;
}

test("a manager opens a music room and changes it while guests listen", async ({ browser, request }) => {
  test.setTimeout(3 * MINUTE);
  const name = `Phòng thử ${Date.now()}`;
  const office = await openOffice(browser);
  const add = async (song: string) => {
    await office.getByLabel("Thêm bài").selectOption({ label: song });
    await office.getByRole("button", { name: "Thêm", exact: true }).click();
  };
  const slip = office.getByRole("article", { name });

  const showId = await test.step("the room plays as soon as it is open", async () => {
    await office.getByRole("tab", { name: "Phòng 24/7" }).click();
    await office.getByLabel("Tên phòng").fill(name);
    await add("Điệu bolero dưới trăng");
    await add("Khúc ballad khuya");
    const opened = office.waitForResponse(
      (response) => response.request().method() === "POST" && response.url().endsWith("/staff/rooms"),
    );
    await office.getByRole("button", { name: "Mở phòng" }).click();
    const answer = (await (await opened).json()) as { showId: string };
    await expect(slip).toContainText("Đang phát:");
    return answer.showId;
  });

  const current = async (): Promise<CurrentSegment> => {
    const answer = await request.get(`/api/v1/shows/${showId}/stage`);
    return ((await answer.json()) as { cue: { current: CurrentSegment } }).cue.current;
  };

  const guests = await Promise.all([sitDown(browser, showId, "An"), sitDown(browser, showId, "Bình")]);
  await expect.poll(async () => (await current()).kind, { timeout: 30_000 }).toBe("song");
  const before = await current();

  await test.step("a new song does not interrupt the one that plays", async () => {
    await slip.getByRole("button", { name: "Đổi bài" }).click();
    await add("Điệu valse ngày mưa");
    await office.getByRole("button", { name: "Lưu thay đổi" }).click();
    await expect(slip).toContainText("3 bài");
    expect(await current()).toMatchObject({ ...before });
  });

  await test.step("a guest asks for a song, and everybody sees when it comes", async () => {
    const [asking, listening] = guests;
    if (!asking || !listening) throw new Error("nobody came");
    for (const guest of guests) await guest.locator(".actions").getByRole("button", { name: "Xin bài" }).click();
    // This place is recognised by its address alone, so the test needs no other server.
    await asking.getByRole("tab", { name: "Dán link" }).click();
    await asking.getByLabel("Link bài hát").fill("https://zingmp3.vn/bai-hat/Dieu-Bolero-Duoi-Trang/ZW6ABC.html");
    await asking.getByRole("button", { name: "Xem bài" }).click();
    await expect(asking.getByText("Zing MP3 chưa có trình phát cho trang khác dùng.")).toBeVisible();
    await asking.locator(".linkedTrack").getByRole("button", { name: "Xin bài Điệu bolero dưới trăng" }).click();
    for (const guest of guests) {
      await expect(guest.getByRole("region", { name: "Đang chờ tới lượt" })).toContainText("Điệu bolero dưới trăng");
    }
    await expect(listening.getByRole("button", { name: "Rút lại" })).toHaveCount(0);
    await expect(slip.getByRole("region", { name: "Khách đang xin" })).toContainText("Điệu bolero dưới trăng");
    expect(await current()).toMatchObject({ ...before });
    await asking.getByRole("button", { name: "Rút lại" }).click();
    for (const guest of guests) await expect(guest.getByRole("region", { name: "Đang chờ tới lượt" })).toHaveCount(0);
  });

  await test.step("simulated guests fill the room, are marked, and answer", async () => {
    await slip.getByLabel("Khách giả lập").selectOption("Cho đủ 5 người");
    for (const guest of guests) {
      await expect(guest.locator(".roomHeader .count")).toHaveText("2 khách, 3 giả lập", { timeout: 40_000 });
      await guest.locator(".actions").getByRole("button", { name: "Trò chuyện" }).click();
      await guest.getByPlaceholder("Nhắn vài lời…").fill("Chào cả nhà");
      await guest.getByRole("button", { name: "Gửi" }).click();
      await expect(guest.locator(".chat li", { has: guest.locator(".companion") }).first()).toBeVisible({ timeout: 20_000 });
    }
  });

  await test.step("what people said is kept, and only that", async () => {
    const [guest] = guests;
    if (!guest) throw new Error("nobody came");
    const showId = new URL(guest.url()).pathname.split("/").at(-1);
    await expect(async () => {
      const answer = await guest.request.get(`/api/v1/shows/${showId}/chat-messages?scope=area`);
      const { messages } = (await answer.json()) as { messages: { text: string }[] };
      expect(messages.map(({ text }) => text)).toEqual(["Chào cả nhà", "Chào cả nhà"]);
    }).toPass({ timeout: 15_000 });
  });

  await test.step("the office counts people and what they said, and nobody else", async () => {
    await office.getByRole("tab", { name: "Thống kê" }).click();
    await office.getByRole("button", { name: new RegExp(name) }).click();
    // The page asks again on its own. Coming back to it asks at once.
    await expect(async () => {
      await office.getByRole("button", { name: "Về thống kê chung" }).click();
      await office.getByRole("button", { name: new RegExp(name) }).click();
      const figures = office.locator(".figures");
      await expect(figures).toContainText("Đông nhất cùng lúc2 người", { timeout: 2_000 });
      await expect(figures).toContainText("Tin nhắn2", { timeout: 100 });
    }).toPass({ timeout: 40_000 });
    await office.getByRole("tab", { name: "Phòng 24/7" }).click();
  });

  await test.step("closing it sends everybody home", async () => {
    await slip.getByRole("button", { name: "Đóng phòng" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    await expect(slip).toHaveCount(0);
    // The Directors answer from memory for a second.
    await expect.poll(async () => (await current()).kind).toBe("cancelled");
    for (const guest of guests) await expect(guest.getByText("Phòng nhạc đã đóng cửa.", { exact: false })).toBeVisible();
  });
});
