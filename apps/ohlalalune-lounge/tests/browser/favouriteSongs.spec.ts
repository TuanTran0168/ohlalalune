import { expect, type Page, test } from "@playwright/test";

import type { FavouriteSong } from "@/api/director";

import { goIn, HOUSE_SONG, openEvening, SHOW_ID } from "./pretendedBackend";

const SONG_LENGTH = 90_000;

/** Adds the favourite songs to the pretended Director. */
class PretendedFavourites {
  /** Performances of this show that are liked, and under which name. */
  readonly liked = new Map<string, string>();
  songs: FavouriteSong[] = [];
  isFull = false;
  readonly revisions: (string | null)[] = [];

  async open(page: Page): Promise<void> {
    await page.route("**/api/v1/favourite-songs", (route) => route.fulfill({ json: { songs: this.songs } }));
    await page.route("**/api/v1/favourite-songs/*", (route) => {
      const dropped = new URL(route.request().url()).pathname.split("/").at(-1);
      this.songs = this.songs.filter((song) => song.favouriteSongId !== dropped);
      for (const [performanceId, kept] of this.liked) if (kept === dropped) this.liked.delete(performanceId);
      return route.fulfill({ status: 204 });
    });
    await page.route(`**/api/v1/shows/${SHOW_ID}/favourite-songs?*`, (route) => {
      this.revisions.push(new URL(route.request().url()).searchParams.get("revision"));
      return route.fulfill({
        json: { songs: [...this.liked].map(([performanceId, favouriteSongId]) => ({ performanceId, favouriteSongId })) },
      });
    });
    await page.route(`**/api/v1/shows/${SHOW_ID}/favourite-songs/*`, (route) => {
      if (this.isFull) return route.fulfill({ status: 409, json: { code: "too_many_favourites", message: "" } });
      const performanceId = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
      this.liked.set(performanceId, `kept-${performanceId}`);
      return route.fulfill({ json: { favouriteSongId: `kept-${performanceId}` } });
    });
  }
}

test("a guest keeps the song that is sung, and lets it go again", async ({ page }, info) => {
  const favourites = new PretendedFavourites();
  const backend = await openEvening(page);
  await favourites.open(page);
  await goIn(page);
  const heart = page.getByRole("button", { name: /^(Thích|Đã thích)$/ });
  await expect(heart).toHaveCount(0);

  backend.change({
    segmentId: "song",
    kind: "song",
    performanceId: "house",
    stagingMode: "singer_solo",
    startsAtMilliseconds: Date.now() - 10_000,
    endsAtMilliseconds: Date.now() + SONG_LENGTH,
  });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  const box = await heart.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(`Đã giữ “${HOUSE_SONG.title}” trong Bài yêu thích.`)).toBeVisible();
  expect([...favourites.liked.keys()]).toEqual(["house"]);
  await page.screenshot({ path: `test-results/heart-${info.project.name}.png` });

  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  expect(favourites.liked.size).toBe(0);
  favourites.isFull = true;
  await heart.click();
  await expect(page.getByText(/^Bạn đã giữ 100 bài/)).toBeVisible();
  await expect(heart).toHaveAttribute("aria-pressed", "false");

  // Nobody sings in the pause.
  backend.change({ segmentId: "pause", kind: "interlude", startsAtMilliseconds: Date.now(), caption: "Nghỉ một chút" });
  await expect(heart).toHaveCount(0);
  // Asked anew with every change, about the songs the browser knows of.
  expect(favourites.revisions).toEqual(["1", "2", "3"]);
});

test("the list says where each song can be heard first", async ({ page }, info) => {
  const now = Date.now();
  const favourites = new PretendedFavourites();
  await openEvening(page);
  await favourites.open(page);
  const hearing = (mode: "once" | "loop", atMilliseconds: number) => ({
    showId: SHOW_ID,
    showTitle: "Hiên đèn lồng",
    mode,
    atMilliseconds,
  });
  favourites.songs = [
    { favouriteSongId: "1", title: "Khúc ballad khuya", artist: "Ban nhạc nhà", hearing: hearing("loop", now - 1_000) },
    { favouriteSongId: "2", title: "Điệu valse ngày mưa", artist: "Ban nhạc nhà", hearing: hearing("loop", now + 600_000) },
    { favouriteSongId: "3", title: "Điệu bolero dưới trăng", artist: "Ban nhạc nhà", hearing: hearing("once", now + 86_400_000) },
    { favouriteSongId: "4", title: "Một bài đã lâu không hát mà tên thì rất dài", artist: "Ban nhạc nhà" },
  ];
  await page.goto("/favourite-songs");
  const item = (title: string) => page.getByRole("listitem", { name: title });
  await expect(item("Khúc ballad khuya").getByRole("link", { name: "Đang hát ở “Hiên đèn lồng”" })).toHaveAttribute(
    "href",
    `/shows/${SHOW_ID}`,
  );
  await expect(item("Điệu valse ngày mưa")).toContainText(/Tới lượt lúc \d\d:\d\d ở “Hiên đèn lồng”/);
  await expect(item("Điệu bolero dưới trăng")).toContainText(/Trong đêm “Hiên đèn lồng”, \d\d:\d\d/);
  await expect(item("Một bài đã lâu")).toContainText("Lúc này chưa có nơi nào hát bài này.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/favourites-${info.project.name}.png`, fullPage: true });

  await item("Điệu valse ngày mưa").getByRole("button", { name: "Bỏ" }).click();
  await item("Điệu valse ngày mưa").getByRole("button", { name: "Bấm lần nữa để bỏ" }).click({ delay: 600 });
  await expect(item("Điệu valse ngày mưa")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);

  favourites.songs = [];
  await page.reload();
  await expect(page.getByText(/^Chưa có bài nào/)).toBeVisible();
});
