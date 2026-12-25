import { expect, test } from "@playwright/test";

import { openOffice, schedule } from "./office";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const EVENING = "Đêm nhung đỏ";
const SONG = "Khúc ballad khuya";
/** The Director looks for news every half minute. */
const NEWS = { timeout: 45_000 };

interface Hearing {
  showId: string;
  mode: string;
}

test("a song liked in a music room is found again, and the guest hears of an evening that has it", async ({ browser }) => {
  test.setTimeout(3 * MINUTE);
  const name = `Phòng tim ${Date.now()}`;
  const [office, guest] = await Promise.all([openOffice(browser), browser.newPage()]);

  const roomId = await test.step("a room plays the song", async () => {
    await office.getByRole("tab", { name: "Phòng 24/7" }).click();
    await office.getByLabel("Tên phòng").fill(name);
    await office.getByLabel("Thêm bài").selectOption({ label: SONG });
    await office.getByRole("button", { name: "Thêm", exact: true }).click();
    const opened = office.waitForResponse(
      (response) => response.request().method() === "POST" && response.url().endsWith("/staff/rooms"),
    );
    await office.getByRole("button", { name: "Mở phòng" }).click();
    return ((await (await opened).json()) as { showId: string }).showId;
  });

  await test.step("the guest likes it", async () => {
    await guest.goto(`/shows/${roomId}`);
    await guest.getByLabel("Tên của bạn").fill("An");
    await guest.getByRole("button", { name: "Vào thẳng" }).click();
    await guest.getByRole("button", { name: "Thích", exact: true }).click({ timeout: 30_000 });
    await expect(guest.getByRole("button", { name: "Đã thích" })).toBeVisible();
    await guest.reload();
    await guest.getByRole("button", { name: "Vào thẳng" }).click();
    await expect(guest.getByRole("button", { name: "Đã thích" })).toBeVisible({ timeout: 30_000 });
  });

  await test.step("another song comes into the room, and the heart stays", async () => {
    const slip = office.getByRole("article", { name });
    await slip.getByRole("button", { name: "Đổi bài" }).click();
    await office.getByLabel("Thêm bài").selectOption({ label: "Điệu valse ngày mưa" });
    await office.getByRole("button", { name: "Thêm", exact: true }).click();
    const askedAgain = guest.waitForResponse((response) => response.url().includes("/favourite-songs?revision=2"));
    await office.getByRole("button", { name: "Lưu thay đổi" }).click();
    expect(((await (await askedAgain).json()) as { songs: unknown[] }).songs).toHaveLength(1);
    await expect(guest.getByRole("button", { name: "Đã thích" })).toBeVisible();
  });

  await test.step("the list knows a room where it is sung", async () => {
    const answer = guest.waitForResponse((response) => response.url().endsWith("/api/v1/favourite-songs"));
    await guest.goto("/favourite-songs");
    const { songs } = (await (await answer).json()) as { songs: { title: string; hearing?: Hearing }[] };
    expect(songs).toMatchObject([{ title: SONG, hearing: { mode: "loop" } }]);
    await expect(guest.getByRole("listitem", { name: SONG }).getByRole("link", { name: /^(Đang hát|Tới lượt)/ })).toBeVisible();
  });

  await test.step("an evening with the song is told once", async () => {
    await office.getByRole("tab", { name: "Đêm diễn" }).click();
    await schedule(office, { title: EVENING, startsAtMilliseconds: Date.now() + 5 * HOUR });
    await guest.goto("/notices");
    const news = guest.getByRole("listitem").filter({ hasText: `có bài “${SONG}” mà bạn thích` });
    await expect
      .poll(async () => {
        await guest.reload();
        return news.count();
      }, NEWS)
      .toBe(1);
  });

  await test.step("the room closes", async () => {
    await office.getByRole("tab", { name: "Phòng 24/7" }).click();
    const slip = office.getByRole("article", { name });
    await slip.getByRole("button", { name: "Đóng phòng" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    await expect(slip).toHaveCount(0);
  });
});
