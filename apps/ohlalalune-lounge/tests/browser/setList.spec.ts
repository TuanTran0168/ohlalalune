import { expect, test } from "@playwright/test";

import type { ListedSong } from "@/api/director";

import { goIn, HOUSE_SONG, openEvening, YOUTUBE_SONG } from "./pretendedBackend";

const MINUTE = 60_000;

/** One song after the other, three minutes each, with the third on stage. */
function songsAround(now: number, count: number): ListedSong[] {
  return Array.from({ length: count }, (_, index) => ({
    performanceId: `song-${index}`,
    title: `Bài số ${index}`,
    artist: "Ban nhạc nhà",
    genreKey: "jazz",
    startsAtMilliseconds: now + (index - 2) * 3 * MINUTE - MINUTE,
    endsAtMilliseconds: now + (index - 1) * 3 * MINUTE - MINUTE,
  }));
}

test("a guest finds the song that was sung a moment ago and what comes next", async ({ page }, info) => {
  const now = Date.now();
  const songs = songsAround(now, 14);
  const current = { kind: "song", performanceId: "house", stagingMode: "singer_solo" } as const;
  const backend = await openEvening(page, {
    mode: "loop",
    setList: { songs, dayParts: [] },
    performances: { house: HOUSE_SONG, "song-1": HOUSE_SONG },
    current: { ...current, segmentId: "s2", startsAtMilliseconds: now - MINUTE, endsAtMilliseconds: now + 2 * MINUTE },
  });
  await page.route("**/favourite-songs?*", (route) => route.fulfill({ json: { songs: [] } }));
  await page.route("**/favourite-songs/*", (route) => route.fulfill({ json: { favouriteSongId: "kept" } }));
  await goIn(page);
  await page.getByRole("button", { name: "Bài hát" }).click();
  const panel = page.getByRole("complementary", { name: "Bài hát" });
  const lines = panel.getByRole("listitem");
  await expect(lines).toHaveCount(14);
  await expect(lines.nth(2)).toHaveAttribute("aria-current", "true");
  await expect(lines.nth(2)).toHaveText(/^Đang hátBài số 2/);
  await expect(lines.nth(3)).toHaveText(/^\d\d:\d\dBài số 3Ban nhạc nhà · Jazz/);
  // The list opens at this moment, and the way out stays where it is.
  await expect(lines.nth(2)).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(panel.getByRole("button", { name: "Đóng" })).toBeInViewport();

  const heart = panel.getByRole("button", { name: "Thích bài Bài số 1", exact: true });
  const box = await heart.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Đã giữ “Bài số 1” trong Bài yêu thích.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/set-list-${info.project.name}.png` });

  // The next song begins: the list moves on without asking the Director again.
  const asked = () => backend.requests.filter((request) => request.endsWith("/set-list")).length;
  const before = asked();
  backend.send({
    type: "stage_cue",
    serverTimeMilliseconds: Date.now(),
    data: {
      order: [1, 0, 1],
      sceneryKey: "velvet_room",
      current: {
        ...current,
        segmentId: "s3",
        startsAtMilliseconds: now + 2 * MINUTE,
        endsAtMilliseconds: now + 5 * MINUTE,
      },
    },
  });
  await expect(lines.nth(3)).toHaveAttribute("aria-current", "true");
  expect(asked()).toBe(before);
});

test("a song the room still chooses leads to the slip of paper", async ({ page }) => {
  const now = Date.now();
  await openEvening(page, {
    setList: {
      songs: [{ startsAtMilliseconds: now + MINUTE, endsAtMilliseconds: now + 4 * MINUTE, isOpenToRequests: true }],
      dayParts: [],
    },
  });
  await goIn(page);
  await page.getByRole("button", { name: "Bài hát" }).click();
  const panel = page.getByRole("complementary", { name: "Bài hát" });
  await expect(panel.getByText("Bài do cả phòng chọn")).toBeVisible();
  await panel.getByRole("button", { name: "Xin bài" }).click();
  await expect(page.getByRole("complementary", { name: "Xin bài" })).toBeVisible();
});

test("a pause in a music room says what will be sung", async ({ page }) => {
  const now = Date.now();
  const next = { segmentId: "s2", kind: "song", performanceId: "youtube", stagingMode: "big_screen" } as const;
  await openEvening(page, {
    mode: "loop",
    current: { segmentId: "s1", kind: "interlude", startsAtMilliseconds: now, endsAtMilliseconds: now + MINUTE },
    next: { ...next, startsAtMilliseconds: now + MINUTE, endsAtMilliseconds: now + 4 * MINUTE },
  });
  await goIn(page);
  await expect(page.getByText(`Sắp hát: ${YOUTUBE_SONG.title}`).first()).toBeVisible();
});
