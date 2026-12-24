import type { CueSegment, StageCue } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import { goIn, HOUSE_SONG, openEvening, PretendedBackend, SHOW_ID, YOUTUBE_SONG } from "./pretendedBackend";

const goodbye = (encoreShare?: number): CueSegment => ({
  segmentId: "goodbye",
  kind: "finale",
  startsAtMilliseconds: Date.now(),
  endsAtMilliseconds: Date.now() + 40_000,
  caption: "Hẹn gặp lại",
  ...(encoreShare && { encoreShare }),
});

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("the room asks for one more song, and sees how many do", async ({ page }) => {
  const backend = await openEvening(page);
  await goIn(page);
  const ask = page.getByRole("button", { name: "Hát nữa đi!" });
  backend.change(goodbye());
  await expect(page.getByText("Hẹn gặp lại")).toBeVisible();
  await expect(ask).toHaveCount(0);

  backend.change({ ...goodbye(0.5), segmentId: "prepared" });
  await expect(page.getByText(/Nửa phòng cùng xin/)).toBeVisible();
  await ask.click();
  await expect(ask).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => backend.messages("gesture").at(-1)?.data).toEqual({ key: "encore", isActive: true });
  backend.send({
    type: "room_pulse",
    serverTimeMilliseconds: Date.now(),
    data: { audienceCount: 128, gestures: { encore: { share: 0.25 } } },
  });
  await expect(page.getByText("25% phòng đang xin hát thêm, cần 50%")).toBeVisible();
  await expect(page.getByRole("meter")).toHaveAttribute("aria-valuenow", "50");

  // A lost connection must not cost the guest their voice.
  await backend.disconnect();
  await expect.poll(() => backend.messages("gesture").length, { timeout: 10_000 }).toBe(2);
  expect(backend.messages("gesture").at(-1)?.data).toEqual({ key: "encore", isActive: true });
  await ask.click();
  await expect.poll(() => backend.messages("gesture").at(-1)?.data).toEqual({ key: "encore", isActive: false });

  backend.change({ segmentId: "encore-walk-on", kind: "walk_on", startsAtMilliseconds: Date.now() });
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole("meter")).toHaveCount(0);
});

const NIGHT = Date.UTC(2026, 10, 20, 13, 0);
const MINUTE = 60_000;

/** Four minutes: a song of the house band, a talk, a video and the end. */
async function openMemory(page: Page): Promise<PretendedBackend> {
  const parts: [CueSegment["kind"], number, Partial<CueSegment>][] = [
    ["song", 0, { performanceId: "house", stagingMode: "singer_solo" }],
    ["interlude", MINUTE, { caption: "Nâng ly nhé" }],
    ["song", 2 * MINUTE, { performanceId: "youtube", stagingMode: "big_screen" }],
    ["finished", 4 * MINUTE, {}],
  ];
  const segments = parts.map(([kind, at, more], index): CueSegment => ({
    segmentId: `part-${index}`,
    kind,
    startsAtMilliseconds: NIGHT + at,
    ...(parts[index + 1] && { endsAtMilliseconds: NIGHT + (parts[index + 1]?.[1] ?? 0) }),
    ...more,
  }));
  const cues = segments.map((current, index): StageCue => {
    const next = segments[index + 1];
    return { order: [4, 0, index], sceneryKey: "velvet_room", current, ...(next && { next }) };
  });
  const moments = Array.from({ length: 12 }, (_, index) => ({
    atMilliseconds: NIGHT + MINUTE + index * 2_000,
    pulse: { audienceCount: 57, gestures: { clap: { rate: 0.9 - index * 0.07 } } },
  }));
  const evening = {
    ticketStubs: [
      {
        showId: SHOW_ID,
        showTitle: "Đêm thử giọng",
        startsAtMilliseconds: NIGHT,
        sceneryKey: "velvet_room",
        accentColor: "#e8a96b",
        isRemembered: true,
        songs: [{ title: HOUSE_SONG.title, artist: HOUSE_SONG.artist }],
      },
    ],
  };
  const { content } = new PretendedBackend(page, {});
  const backend = new PretendedBackend(page, { ...evening, memory: { content, cues, moments } });
  await backend.open();
  return backend;
}

test("an old evening is lived through again", async ({ page }, info) => {
  const backend = await openMemory(page);
  await page.goto("/ticket-stubs");
  await page.getByRole("link", { name: "Nghe lại đêm này" }).click();
  await expect(page.getByRole("heading", { name: "Đêm thử giọng" })).toBeVisible();
  await page.getByRole("button", { name: "Ngồi lại bàn cũ" }).click();
  await expect(page.getByRole("heading", { name: HOUSE_SONG.title })).toBeVisible();

  const curve = page.getByRole("slider", { name: "Đi tới một lúc khác trong đêm" });
  await expect(curve).toHaveAttribute("aria-valuetext", new RegExp(HOUSE_SONG.title));
  await curve.fill(String(MINUTE + 4_000));
  await expect(page.getByText("Nâng ly nhé")).toBeVisible();
  await expect(page.getByText("57 khách đêm đó")).toBeVisible();
  await page.screenshot({ path: info.outputPath("memory.jpg"), type: "jpeg", quality: 75 });

  // The second jump comes before the player is ready.
  await curve.fill(String(2.5 * MINUTE));
  await curve.fill(String(3 * MINUTE));
  await expect(page.locator(".screen iframe")).toBeVisible();
  const videoTime = () =>
    page.evaluate(() => (window as unknown as { player: { getCurrentTime(): number } }).player.getCurrentTime());
  // The song starts at 10 s of the video, and a minute of it has passed.
  await expect.poll(videoTime).toBeGreaterThanOrEqual(69);
  await curve.press("ArrowLeft");
  await expect(page.getByRole("heading", { name: YOUTUBE_SONG.title })).toBeVisible();
  // Nothing may be in front of the player, the curve included.
  const [player, bar] = await Promise.all([page.locator(".screen").boundingBox(), page.locator(".nightCurve").boundingBox()]);
  expect((player?.y ?? 0) + (player?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  expect(backend.connections, "an old evening needs no live connection").toBe(0);

  await curve.fill(String(4 * MINUTE));
  await expect(page.locator(".screen iframe")).toHaveCount(0);

  await page.getByRole("button", { name: "Âm thanh" }).click();
  await page.getByRole("slider", { name: "Tiếng phòng" }).fill("30");
  await expect(page.getByText("30%")).toBeVisible();
  await expect(curve, "the evening can still be moved").toBeVisible();
  await page.screenshot({ path: `test-results/memory-sound-${test.info().project.name}.png` });
});

test("somebody who was not there is told so", async ({ page }) => {
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: 403, json: { code: "not_attended", message: "" } }));
  await page.goto(`/memories/${SHOW_ID}`);
  await expect(page.getByText(/đã nghe ít nhất một bài đêm đó/)).toBeVisible();
});
