import { expect, type Page, test } from "@playwright/test";

import type { FoundSong } from "@/api/director";

import { listed, openEvening } from "./pretendedBackend";

const ALWAYS_OPEN = { mode: "loop", doorsOpenAtMilliseconds: 0, startsAtMilliseconds: 0 } as const;
const CALENDAR = [[listed("window", "Phòng trong cửa sổ", ALWAYS_OPEN), listed("jazz", "Hầm nhạc jazz", ALWAYS_OPEN)]];
const SMALLEST_TARGET = 44;

const songs = (): FoundSong[] => [
  {
    title: "Đèn khuya",
    artist: "Ban nhạc nhà",
    hearings: [
      { showId: "jazz", showTitle: "Hầm nhạc jazz", mode: "loop", atMilliseconds: Date.now() - 30_000 },
      { showId: "window", showTitle: "Phòng trong cửa sổ", mode: "loop", atMilliseconds: Date.now() + 600_000 },
    ],
  },
  {
    title: "Một bài có cái tên rất dài để xem có bị tràn ra ngoài màn hình nhỏ hay không",
    artist: "An",
    hearings: [{ showId: "evening", showTitle: "Đêm bến trăng", mode: "once", atMilliseconds: Date.now() + 86_400_000 }],
  },
];

const box = (page: Page) => page.getByRole("searchbox", { name: "Tìm bài hát" });
const topOf = (page: Page) => box(page).evaluate((input) => Math.round(input.getBoundingClientRect().top));
const answers = (page: Page) => page.getByRole("region", { name: "Bài tìm thấy" });

test("a guest finds a song and goes where it is sung", async ({ page }, info) => {
  const asked: string[] = [];
  await openEvening(page, {
    calendar: CALENDAR,
    songsFor: (words) => {
      asked.push(words);
      return words === "den khuya" ? songs() : [];
    },
  });
  await page.goto("/");
  await expect(page.getByRole("article")).toHaveCount(1);
  await box(page).pressSequentially("den khuya", { delay: 20 });
  await expect(answers(page).getByRole("status")).toHaveText("2 bài");
  // Not one question for every letter.
  expect(asked.length).toBeLessThan(4);
  await expect(page.getByRole("article")).toHaveCount(0);
  const onStage = answers(page).getByRole("link", { name: "Đang hát ở “Hầm nhạc jazz”" });
  await expect(onStage).toHaveAttribute("href", "/shows/jazz");
  await expect(answers(page).getByRole("link", { name: /^Tới lượt lúc .* ở “Phòng trong cửa sổ”$/ })).toBeVisible();
  await expect(answers(page).getByRole("link", { name: /^Trong đêm “Đêm bến trăng”/ })).toBeVisible();
  expect((await onStage.boundingBox())?.height).toBeGreaterThanOrEqual(SMALLEST_TARGET);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(box(page)).toBeInViewport({ ratio: 1 });
  await expect(onStage).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: `test-results/song-search-${info.project.name}.png` });

  await box(page).fill("");
  await expect(answers(page)).toHaveCount(0);
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("a short answer leaves the box where it is", async ({ page }) => {
  await openEvening(page, { calendar: CALENDAR, songsFor: (words) => (words === "den" ? songs() : []) });
  await page.goto("/");
  await box(page).fill("den");
  await expect(answers(page).getByRole("status")).toHaveText("2 bài");
  await expect.poll(() => topOf(page)).toBeLessThan(200);
  const before = await topOf(page);
  await box(page).fill("den nobody");
  await expect(answers(page).getByRole("status")).toContainText("Chưa phòng nào hát bài này");
  expect(await topOf(page)).toBe(before);
});

test("a late answer to earlier words is not shown", async ({ page }) => {
  await openEvening(page, { calendar: CALENDAR, songsFor: () => [] });
  await page.route("**/api/v1/songs?words=den", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    await route.fulfill({ json: { songs: songs() } });
  });
  await page.goto("/");
  const first = page.waitForResponse((response) => response.url().endsWith("words=den"));
  await box(page).fill("den");
  await page.waitForRequest((request) => request.url().endsWith("words=den"));
  await box(page).fill("den lanh");
  await expect(answers(page).getByRole("status")).toContainText("Chưa phòng nào hát bài này");
  await first;
  await expect(answers(page).getByRole("listitem")).toHaveCount(0);
});

test("a search that fails says so and keeps the page", async ({ page }) => {
  await openEvening(page, { calendar: CALENDAR });
  await page.route("**/api/v1/songs?**", (route) => route.fulfill({ status: 503, json: { code: "busy", message: "" } }));
  await page.goto("/");
  await box(page).fill("den");
  await expect(answers(page).getByRole("status")).toContainText("Chưa tìm được lúc này");
});
