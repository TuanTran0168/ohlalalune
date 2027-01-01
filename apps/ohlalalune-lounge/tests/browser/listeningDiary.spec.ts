import { expect, type Page, test } from "@playwright/test";

import type { HeardSong, ListeningDiary } from "@/api/director";

import { openEvening, SHOW_ID } from "./pretendedBackend";

const HOUR = 60 * 60_000;
const SMALLEST_TARGET = 44;

/** Keeps the diary of the pretended Director. */
class PretendedDiary {
  diary: ListeningDiary = { isOffered: true, isKept: true, songs: [] };
  isBroken = false;

  async open(page: Page): Promise<void> {
    const change = (songId: string, fields: Partial<HeardSong>) => {
      this.diary.songs = this.diary.songs.map((song) => (song.heardSongId === songId ? { ...song, ...fields } : song));
    };
    await page.route("**/api/v1/listening-diary", (route) => {
      if (this.isBroken) return route.fulfill({ status: 503, json: { code: "unavailable", message: "" } });
      const request = route.request();
      if (request.method() === "GET") return route.fulfill({ json: this.diary });
      if (request.method() === "DELETE") this.diary.songs = [];
      else this.diary.isKept = (request.postDataJSON() as { isKept: boolean }).isKept;
      return route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/listening-diary/songs/*", (route) => {
      const removed = new URL(route.request().url()).pathname.split("/").at(-1);
      this.diary.songs = this.diary.songs.filter((song) => song.heardSongId !== removed);
      return route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/listening-diary/songs/*/favourite", (route) => {
      const liked = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
      change(liked, { favouriteSongId: `kept-${liked}` });
      return route.fulfill({ json: { favouriteSongId: `kept-${liked}` } });
    });
    await page.route("**/api/v1/favourite-songs/*", (route) => {
      const dropped = new URL(route.request().url()).pathname.split("/").at(-1)?.replace("kept-", "") ?? "";
      change(dropped, { favouriteSongId: undefined });
      return route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/favourite-songs", (route) => route.fulfill({ json: { songs: [] } }));
  }
}

/** Noon where the browser is, so that an hour more or less stays on the same day. */
const NOON = Date.parse("2027-01-20T12:00:00+07:00");

const heard = (heardSongId: string, title: string, hoursAgo: number, more: Partial<HeardSong> = {}): HeardSong => ({
  heardSongId,
  title,
  artist: "Ban nhạc nhà",
  showTitle: "Hiên đèn lồng",
  heardAtMilliseconds: NOON - hoursAgo * HOUR,
  times: 1,
  ...more,
});

async function openDiary(page: Page, songs: HeardSong[]): Promise<PretendedDiary> {
  const pretended = new PretendedDiary();
  pretended.diary.songs = songs;
  await page.clock.setFixedTime(NOON);
  await openEvening(page);
  await pretended.open(page);
  await page.goto("/favourite-songs");
  await page.getByRole("navigation", { name: "Bài của bạn" }).getByRole("link", { name: "Đã nghe" }).click();
  await expect(page.getByRole("heading", { name: "Nhật ký nghe" })).toBeVisible();
  return pretended;
}

test("a guest finds a song of yesterday, likes it, and knows where it is sung again", async ({ page }, info) => {
  const pretended = await openDiary(page, [
    heard("1", "Khúc ballad khuya", 1, {
      times: 3,
      hearing: { showId: SHOW_ID, showTitle: "Hiên đèn lồng", mode: "loop", atMilliseconds: NOON - 1_000 },
    }),
    heard("2", "Điệu valse ngày mưa", 2),
    heard("3", "Một bài có cái tên rất dài mà ai cũng quên ngay khi vừa bước ra khỏi phòng", 24),
    heard("4", "Điệu bolero dưới trăng", 24 * 9),
  ]);
  const day = (name: string | RegExp) => page.getByRole("region", { name });
  await expect(day("Hôm nay").getByRole("listitem")).toHaveCount(2);
  await expect(day("Hôm qua").getByRole("listitem")).toHaveCount(1);
  await expect(day(/11\/1\/2027/).getByRole("listitem")).toHaveCount(1);

  const first = page.getByRole("listitem", { name: "Khúc ballad khuya" });
  await expect(first).toContainText("Nghe 3 lần, lần cuối lúc 11:00 ở “Hiên đèn lồng”");
  await expect(first.getByRole("link")).toHaveAttribute("href", `/shows/${SHOW_ID}`);
  const second = page.getByRole("listitem", { name: "Điệu valse ngày mưa" });
  await expect(second).toContainText("Nghe lúc 10:00 ở “Hiên đèn lồng”");
  // Most songs of an old diary are played nowhere, and nobody has to read that each time.
  await expect(second.getByRole("link")).toHaveCount(0);

  const heart = second.getByRole("button", { name: "Thích bài Điệu valse ngày mưa" });
  const box = await heart.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(SMALLEST_TARGET);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  expect(pretended.diary.songs[1]?.favouriteSongId).toBe("kept-2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/diary-${info.project.name}.png`, fullPage: true });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");

  // The way here leads through the favourite songs.
  const navigation = page.getByRole("navigation", { name: "Đi tới" });
  await expect(navigation.getByRole("link", { name: "Yêu thích" })).toHaveAttribute("aria-current", "true");
});

test("a guest stops the diary, removes a song, and clears it", async ({ page }) => {
  const pretended = await openDiary(page, [heard("1", "Khúc ballad khuya", 1), heard("2", "Điệu valse ngày mưa", 2)]);
  await page.getByRole("button", { name: "Tắt ghi nhật ký" }).click();
  await expect(page.getByText(/^Đang tắt\./)).toBeVisible();
  expect(pretended.diary.isKept).toBe(false);
  // What is written down stays until the guest removes it.
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);

  const song = page.getByRole("listitem", { name: "Điệu valse ngày mưa" });
  await song.getByRole("button", { name: "Bỏ" }).click();
  await expect(song).toBeVisible();
  // The clock of this page stands still, but that of an event does not.
  await song.getByRole("button", { name: "Bỏ nhé?" }).click({ delay: 600 });
  await expect(song).toHaveCount(0);

  await page.getByRole("button", { name: "Xóa hết" }).click();
  await page.getByRole("button", { name: "Bấm lần nữa để xóa hết" }).click({ delay: 600 });
  await expect(page.getByText("Nhật ký đang trống.")).toBeVisible();
  await page.getByRole("button", { name: "Bật ghi nhật ký" }).click();
  await expect(page.getByText(/^Chưa có bài nào\. Nghe được nửa bài/)).toBeVisible();
  expect(pretended.diary).toEqual({ isOffered: true, isKept: true, songs: [] });
});

test("the page says when the house keeps no diaries, and when it does not answer", async ({ page }) => {
  const pretended = await openDiary(page, []);
  pretended.diary.isOffered = false;
  await page.reload();
  await expect(page.getByText("Nhà đang tắt nhật ký nên không ghi bài nào.")).toBeVisible();
  await expect(page.getByRole("button", { name: /ghi nhật ký/ })).toHaveCount(0);
  pretended.isBroken = true;
  await page.reload();
  await expect(page.getByText(/^Chưa mở được nhật ký/)).toBeVisible();
});
