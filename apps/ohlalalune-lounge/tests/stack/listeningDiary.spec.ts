import { expect, test } from "@playwright/test";

import { openOffice } from "./office";

const MINUTE = 60_000;
const SONG = "Khúc ballad khuya";

interface Diary {
  songs: { title: string; times: number; hearing?: { mode: string } }[];
}

test("a song heard in a music room is in the diary, and can be liked after the room is closed", async ({ browser }) => {
  // The guest stays until the end of a whole song.
  test.setTimeout(6 * MINUTE);
  const name = `Phòng nhật ký ${Date.now()}`;
  const [office, guest] = await Promise.all([openOffice(browser), browser.newPage()]);
  const slip = office.getByRole("article", { name });
  const readDiary = async () => (await (await guest.request.get("/api/v1/listening-diary")).json()) as Diary;

  const roomId = await test.step("a room plays one song, round and round", async () => {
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

  await test.step("the guest listens until it begins again", async () => {
    await guest.goto(`/shows/${roomId}`);
    await guest.getByLabel("Tên của bạn").fill("An");
    await guest.getByRole("button", { name: "Vào thẳng" }).click();
    await expect(guest.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
    expect((await readDiary()).songs).toEqual([]);
    await expect.poll(async () => (await readDiary()).songs, { timeout: 5 * MINUTE, intervals: [2_000] }).toHaveLength(1);
    expect((await readDiary()).songs).toMatchObject([{ title: SONG, times: 1, hearing: { mode: "loop" } }]);
  });

  await test.step("the room closes", async () => {
    await slip.getByRole("button", { name: "Đóng phòng" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    await expect(slip).toHaveCount(0);
  });

  await test.step("the song is still there, and the heart stays", async () => {
    await guest.goto("/listening-diary");
    const line = guest.getByRole("listitem", { name: SONG });
    await expect(line).toContainText(`ở “${name}”`);
    await line.getByRole("button", { name: `Thích bài ${SONG}` }).click();
    await expect(line.getByRole("button", { name: `Thích bài ${SONG}` })).toHaveAttribute("aria-pressed", "true");
    await guest.getByRole("link", { name: "Yêu thích", exact: true }).last().click();
    await expect(guest.getByRole("listitem", { name: SONG })).toBeVisible();
  });
});
