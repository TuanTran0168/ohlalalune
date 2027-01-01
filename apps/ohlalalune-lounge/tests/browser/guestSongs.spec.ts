import { expect, type Page, test } from "@playwright/test";

import type { GuestSongBook, LinkedTrack } from "@/api/director";

import { coveredBy, goIn, HOUSE_SONG, openEvening, YOUTUBE_SONG } from "./pretendedBackend";

const MINUTE = 60_000;
const LINK = "https://youtu.be/aqz-KE-bpKQ";

const song = (index: number, title: string) => ({
  performanceId: `song-${index}`,
  title,
  artist: "Ban nhạc nhà",
  durationMilliseconds: 3 * MINUTE,
});

const ROOM_SONGS = [
  song(1, "Điệu bolero dưới trăng"),
  ...Array.from({ length: 9 }, (_, index) => song(index + 2, `Bài số ${index + 2}`)),
];

const LINKED: LinkedTrack = {
  provider: "youtube",
  isPlayable: true,
  trackId: "aqz-KE-bpKQ",
  title: "Mưa trên phố",
  artist: "Kênh của nghệ sĩ",
  similar: [],
};

/** A room with its queue, and what the Director answers about it. */
async function openRoom(page: Page, { linked = LINKED, ...known }: Partial<GuestSongBook> & { linked?: LinkedTrack } = {}) {
  const now = Date.now();
  const guestSongs: GuestSongBook = {
    takesGuestSongs: true,
    takesLinks: true,
    songs: ROOM_SONGS,
    queue: [],
    maximumWaiting: 10,
    ...known,
  };
  const current = { kind: "song", segmentId: "s1", performanceId: "youtube", stagingMode: "big_screen" } as const;
  const backend = await openEvening(page, {
    mode: "loop",
    performances: { youtube: YOUTUBE_SONG, house: HOUSE_SONG },
    current: { ...current, startsAtMilliseconds: now - MINUTE, endsAtMilliseconds: now + 2 * MINUTE },
    guestSongs,
  });
  const asked: unknown[] = [];
  await page.route("**/guest-songs/links", (route) => route.fulfill({ json: linked }));
  await page.route("**/guest-songs", (route) => {
    asked.push(route.request().postDataJSON());
    guestSongs.queue.push({
      requestId: "mine",
      title: "Bài vừa xin",
      artist: "Ban nhạc nhà",
      startsAtMilliseconds: now + 2 * MINUTE,
      endsAtMilliseconds: now + 5 * MINUTE,
      isMine: true,
    });
    return route.fulfill({ status: 201, json: { requestId: "mine", startsAtMilliseconds: now + 2 * MINUTE, revision: 2 } });
  });
  await page.route("**/guest-songs/mine", (route) => {
    guestSongs.queue = [];
    return route.fulfill({ status: 204 });
  });
  await goIn(page);
  await page.locator(".actions").getByRole("button", { name: "Xin bài" }).click();
  return { asked, backend, panel: page.getByRole("complementary", { name: "Xin bài" }) };
}

const isWideEnough = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("a guest asks for a song of the room, and takes it back", async ({ page }, info) => {
  const { asked, panel } = await openRoom(page);
  await panel.getByLabel("Tìm bài hoặc ca sĩ").fill("dieu bolero");
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  const ask = panel.getByRole("button", { name: "Xin bài Điệu bolero dưới trăng" });
  expect((await ask.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await ask.click();
  const queue = panel.getByRole("region", { name: "Đang chờ tới lượt" });
  await expect(queue).toContainText("Bài của bạn");
  expect(asked).toEqual([{ performanceId: "song-1" }]);
  // One song at a time: the rest of the room wants to hear something too.
  await expect(panel.getByText("Bài của bạn đang chờ.", { exact: false })).toBeVisible();
  await expect(panel.getByRole("tab")).toHaveCount(0);
  await page.screenshot({ path: `test-results/guest-songs-${info.project.name}.png` });
  await queue.getByRole("button", { name: "Rút lại" }).click();
  await expect(queue).toHaveCount(0);
  await expect(panel.getByRole("tab", { name: "Dán link" })).toBeVisible();
});

test("a link is tried before the room hears it", async ({ page }, info) => {
  const { asked, panel } = await openRoom(page, { linked: { ...LINKED, similar: [song(3, "Mưa trên phố (bản hòa tấu)")] } });
  await panel.getByRole("tab", { name: "Dán link" }).click();
  await panel.getByLabel("Link bài hát").fill(LINK);
  await panel.getByRole("button", { name: "Xem bài" }).click();
  await expect(panel.getByRole("heading", { name: "Mưa trên phố", exact: true })).toBeVisible();
  await expect(panel.getByText("Kênh của nghệ sĩ", { exact: true })).toBeVisible();
  await expect(panel.getByText("Phòng có sẵn bài gần giống")).toBeVisible();
  const ask = panel.getByRole("button", { name: "Xin bài này, dài 3:46" });
  await expect(ask).toBeVisible();
  // The song on stage goes on, and the panel leaves its player alone.
  await expect.poll(() => coveredBy(page)).toEqual([]);
  await ask.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/guest-link-${info.project.name}.png` });
  expect(await isWideEnough(page)).toBe(true);
  await ask.click();
  await expect.poll(() => asked).toEqual([{ link: LINK, durationMilliseconds: 226_000 }]);
  await expect(panel.getByText("Bài vừa xin")).toBeVisible();
});

test("a place that does not let a room listen together says so, and helps on", async ({ page }, info) => {
  const { panel } = await openRoom(page, {
    linked: { provider: "spotify", isPlayable: false, title: "Mưa trên phố", artist: "An", similar: [] },
  });
  await panel.getByRole("tab", { name: "Dán link" }).click();
  await panel.getByLabel("Link bài hát").fill("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT");
  await panel.getByRole("button", { name: "Xem bài" }).click();
  await expect(panel.getByText("Nơi có bài này không cho cả phòng nghe chung.")).toBeVisible();
  const elsewhere = panel.getByRole("link", { name: "Tìm bản khác của bài này" });
  expect(new URL((await elsewhere.getAttribute("href")) ?? "").searchParams.get("search_query")).toBe("Mưa trên phố An");
  await page.screenshot({ path: `test-results/guest-link-elsewhere-${info.project.name}.png` });
});

test("what the house does not take is not offered", async ({ page }) => {
  const { panel } = await openRoom(page, { takesLinks: false });
  await expect(panel.getByRole("button", { name: "Xin bài Bài số 2" })).toBeVisible();
  await expect(panel.getByRole("tab")).toHaveCount(0);
});

test("a room that takes no requests still shows what is coming", async ({ page }) => {
  const now = Date.now();
  const queue = [
    {
      requestId: "a",
      title: "Bài đang hát",
      artist: "Bình",
      startsAtMilliseconds: now - 2 * MINUTE,
      endsAtMilliseconds: now + MINUTE,
      isMine: false,
    },
    {
      requestId: "b",
      title: "Bài kế tiếp",
      artist: "Chi",
      startsAtMilliseconds: now + MINUTE,
      endsAtMilliseconds: now + 4 * MINUTE,
      isMine: false,
    },
  ];
  const { panel } = await openRoom(page, { takesGuestSongs: false, queue });
  await expect(panel.getByText("Phòng này đang không nhận xin bài.")).toBeVisible();
  await expect(panel.getByRole("listitem").first()).toHaveText(/Bài đang hátĐang hát · Bình/);
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("button", { name: "Rút lại" })).toHaveCount(0);
});

/** Stand in for the scripts of the other places, and remember what they were told. */
const PRETENDED_SOUNDCLOUD = `window.told = []; window.SC = { Widget: () => {
  const listeners = {};
  setTimeout(() => listeners.ready(), 50);
  return {
    bind: (event, listener) => { listeners[event] = listener; },
    play: () => { window.told.push("play"); listeners.play(); listeners.playProgress({ currentPosition: 0 }); },
    seekTo: (position) => { window.told.push("seek " + Math.round(position / 10000)); },
    setVolume: (volume) => window.told.push("volume " + volume),
    getDuration: (answer) => answer(240000),
  };
} };`;
const PRETENDED_VIMEO = `window.told = []; window.Vimeo = { Player: class {
  listeners = {};
  ready() { return Promise.resolve(); }
  on(event, listener) { this.listeners[event] = listener; }
  play() { window.told.push("play"); this.listeners.playing({ seconds: 60 }); return Promise.resolve(); }
  setCurrentTime(seconds) { window.told.push("seek " + Math.round(seconds / 10)); return Promise.resolve(); }
  setVolume(volume) { window.told.push("volume " + volume); return Promise.resolve(); }
  getDuration() { return Promise.resolve(240); }
  getTextTracks() { return Promise.resolve([{ language: "en" }, { language: "vi-VN" }]); }
  enableTextTrack(language) { window.told.push("captions " + language); return Promise.resolve(); }
  disableTextTrack() { window.told.push("captions off"); return Promise.resolve(); }
  destroy() { return Promise.resolve(); }
} };`;

for (const { body, provider, script } of [
  { provider: "soundcloud", script: "https://w.soundcloud.com/player/api.js", body: PRETENDED_SOUNDCLOUD },
  { provider: "vimeo", script: "https://player.vimeo.com/api/player.js", body: PRETENDED_VIMEO },
] as const) {
  test(`a song from ${provider} is heard from where the room is`, async ({ page }) => {
    await page.route(script, (route) => route.fulfill({ contentType: "text/javascript", body }));
    await page.route(/https:\/\/(w\.soundcloud|player\.vimeo)\.com\/(player\/\?|video)/, (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>player</p>" }),
    );
    const now = Date.now();
    const backend = await openEvening(page, {
      mode: "loop",
      performances: { linked: { ...HOUSE_SONG, source: { kind: "embedded", provider, trackId: "293" } } },
      current: {
        kind: "song",
        segmentId: "s1",
        performanceId: "linked",
        stagingMode: "big_screen",
        startsAtMilliseconds: now - MINUTE,
        endsAtMilliseconds: now + 3 * MINUTE,
      },
    });
    await goIn(page);
    await expect(page.locator(".screen iframe")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { told: string[] }).told))
      .toEqual(expect.arrayContaining(["play", "seek 6"]));
    expect(await coveredBy(page)).toEqual([]);
    await expect.poll(() => backend.messages("playback_report").at(-1)?.data.playerState).toBe("playing");
    await page.locator(".actions").getByRole("button", { name: "Âm thanh" }).click();
    await expect(page.getByRole("checkbox", { name: "Hiện nút điều khiển khi rê chuột vào video" })).toBeVisible();
    const position = backend.messages("playback_report").at(-1)?.data.positionMilliseconds ?? 0;
    expect(Math.abs(position - MINUTE)).toBeLessThan(15_000);
    if (provider !== "vimeo") return;
    const captions = () =>
      page.evaluate(() => (window as unknown as { told: string[] }).told.filter((call) => call.startsWith("captions")).at(-1));
    expect(await captions()).toBe("captions off");
    await page.getByRole("checkbox", { name: "Hiện phụ đề của video" }).check();
    await expect.poll(captions).toBe("captions vi-VN");
  });
}
