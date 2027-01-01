import type { CueSegment } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import { coveredBy, goIn, GUEST_ID, HOUSE_SONG, openEvening, SHOW_ID, YOUTUBE_SONG } from "./pretendedBackend";

const song = (performanceId: string, stagingMode: CueSegment["stagingMode"], startedAgo = 20_000): CueSegment => ({
  segmentId: `song-${performanceId}`,
  kind: "song",
  performanceId,
  stagingMode,
  startsAtMilliseconds: Date.now() - startedAgo,
  endsAtMilliseconds: Date.now() + 90_000,
});

interface PretendedPlayer {
  calls: string[];
  press(isPlaying: boolean): void;
  advertise(): void;
  seekTo(seconds: number): void;
  getCurrentTime(): number;
}
const player = <Answer>(page: Page, use: (player: PretendedPlayer) => Answer) =>
  page.evaluate(`(${use.toString()})(window.player)`) as Promise<Answer>;

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("a guest goes in with one click and the show follows the cue", async ({ page }) => {
  const backend = await openEvening(page);
  await expect(page.getByRole("heading", { name: "Đêm thử giọng" })).toBeVisible();
  await goIn(page);
  await expect(page.getByText(/Khách đang vào bàn/)).toBeVisible();
  await expect(page.locator(".screen")).toBeHidden();

  backend.change(song("youtube", "big_screen"));
  await expect(page.locator(".screen iframe")).toBeVisible();
  await expect(page.getByRole("heading", { name: YOUTUBE_SONG.title })).toBeVisible();
  // It starts where the room is: 20 s into the song, which starts at 10 s.
  expect(await player(page, (current) => current.getCurrentTime())).toBeGreaterThanOrEqual(29);

  backend.change({ segmentId: "talk", kind: "interlude", startsAtMilliseconds: Date.now(), caption: "Nâng ly nhé" });
  await expect(page.getByText("Nâng ly nhé")).toBeVisible();
  await expect(page.locator(".screen iframe")).toHaveCount(0);
});

test("a room that did not answer is tried again with one click", async ({ page }) => {
  await openEvening(page);
  let isDown = true;
  await page.route("**/stage", (route) => (isDown ? route.abort() : route.fallback()));
  await page.reload();
  const again = page.getByRole("button", { name: "Thử lại ngay" });
  await expect(again).toBeVisible();
  await expect(page.getByRole("link", { name: "Xem các đêm khác" })).toBeVisible();
  isDown = false;
  await again.click();
  await expect(page.getByRole("button", { name: "Vào thẳng" })).toBeVisible();
});

test("the show goes on in a tab nobody looks at", async ({ page }) => {
  // A hidden tab gets no animation frames at all.
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  const backend = await openEvening(page);
  await goIn(page);
  backend.change(song("youtube", "big_screen"));
  await expect(page.locator(".screen iframe")).toBeVisible();
  await expect(page.getByRole("heading", { name: YOUTUBE_SONG.title })).toBeVisible();
});

test("the chat opens at the newest message and does not disturb who reads older ones", async ({ page }) => {
  const backend = await openEvening(page);
  await goIn(page);
  const say = (index: number) =>
    backend.send({
      type: "chat_message",
      serverTimeMilliseconds: Date.now(),
      data: {
        chatMessageId: `m${index}`,
        scope: "area",
        guestId: "b",
        displayName: "Bình",
        text: `câu số ${index}`,
        sentAtMilliseconds: Date.now(),
      },
    });
  for (let index = 1; index <= 40; index += 1) say(index);
  await page.getByRole("button", { name: "Trò chuyện" }).click();
  await expect(page.getByText("câu số 40")).toBeInViewport();
  say(41);
  await expect(page.getByText("câu số 41")).toBeInViewport();
  await page.getByText("Bình câu số 1", { exact: true }).evaluate((message) => message.scrollIntoView());
  await expect(page.getByText("Bình câu số 1", { exact: true })).toBeInViewport();
  say(42);
  await expect(page.getByText("câu số 42")).toBeAttached();
  await expect(page.getByText("Bình câu số 1", { exact: true })).toBeInViewport();
});

test("what was said before the guest came can be read page by page, without losing the place", async ({ page }) => {
  const yesterday = Date.now() - 26 * 3_600_000;
  const saidBefore = Array.from({ length: 60 }, (_, index) => ({
    chatMessageId: `k${String(index).padStart(3, "0")}`,
    scope: "area" as const,
    guestId: index === 59 ? "" : "b",
    displayName: index === 59 ? "Khách cũ" : "Bình",
    text: `chuyện cũ ${index}`,
    sentAtMilliseconds: yesterday + index * 1_000,
  }));
  await openEvening(page, { saidBefore });
  await goIn(page);
  await page.getByRole("button", { name: "Trò chuyện" }).click();
  await expect(page.getByText("chuyện cũ 59")).toBeInViewport();
  await expect(page.getByText("Bình chuyện cũ 20", { exact: true })).toBeAttached();
  await expect(page.locator(".chat .when")).toHaveCount(1);
  // Nobody can report or block somebody who is forgotten.
  await expect(page.getByLabel("Tùy chọn cho tin của Khách cũ")).toHaveCount(0);

  await page.getByRole("button", { name: "Xem tin cũ hơn" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Xem tin cũ hơn" }).click();
  await expect(page.getByText("Bình chuyện cũ 0", { exact: true })).toBeAttached();
  // The list grew above what the guest was looking at, and did not jump there.
  await expect(page.getByText("Bình chuyện cũ 0", { exact: true })).not.toBeInViewport();
  await expect(page.getByText("Bình chuyện cũ 19", { exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Xem tin cũ hơn" })).toHaveCount(0);
});

test("tearing the ticket walks into the room", async ({ page }) => {
  await openEvening(page);
  await page.getByLabel("Tên của bạn").fill("An");
  await page.getByRole("button", { name: "Xé vé vào cửa" }).click();
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible({ timeout: 8_000 });
});

for (const [width, height] of [
  [360, 640],
  [320, 568],
  [740, 360],
  [568, 320],
  [768, 1024],
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`nothing covers the YouTube player at ${width} x ${height}`, async ({ page }, info) => {
    test.skip(info.project.name === "phone", "the window sizes are set here");
    await page.setViewportSize({ width, height });
    const backend = await openEvening(page, { current: song("youtube", "singer_beside_screen"), isAutoplayBlocked: true });
    await goIn(page);
    await expect(page.locator(".screen iframe")).toBeVisible();
    await expect(page.getByText(/Bấm nút phát/)).toBeVisible();
    backend.send({
      type: "table_gesture",
      serverTimeMilliseconds: Date.now(),
      data: { key: "raise_glass", guestId: "b", displayName: "Bình" },
    });
    await expect(page.getByText("Bình nâng ly")).toBeVisible();
    expect(await coveredBy(page)).toEqual([]);
    for (const name of ["Trò chuyện", "Bàn", "Xin bài"]) {
      await page.locator(".actions").getByRole("button", { name }).click();
      await expect(page.getByRole("complementary")).toBeVisible();
      await expect.poll(() => coveredBy(page)).toEqual([]);
    }
  });
}

for (const [width, height] of [
  [320, 568],
  [390, 780],
  [740, 360],
  [768, 1024],
  [1280, 720],
] as const) {
  test(`the singer comes first, and a guest can turn to the video at ${width} x ${height}`, async ({ page }, info) => {
    test.skip(info.project.name === "phone", "the window sizes are set here");
    await page.setViewportSize({ width, height });
    await openEvening(page, { current: song("youtube", "big_screen") });
    await goIn(page);
    const screen = page.locator(".screen");
    await expect(screen.locator("iframe")).toBeVisible();
    const toVideo = page.getByRole("button", { name: "Video", exact: true });
    const toSinger = page.getByRole("button", { name: "Ca sĩ", exact: true });
    await expect(toSinger).toHaveCount(0);
    // It plays in its corner, whole and in sight.
    expect(await coveredBy(page)).toEqual([]);
    const small = (await screen.boundingBox())?.width ?? 0;
    await page.waitForTimeout(1_200);
    await page.screenshot({ path: `test-results/singer-${width}.png` });

    await toVideo.click();
    await expect.poll(async () => (await screen.boundingBox())?.width).toBeGreaterThan(small);
    expect(await coveredBy(page)).toEqual([]);
    await toSinger.click();
    await expect.poll(async () => (await screen.boundingBox())?.width).toBe(small);

    // Turning to the video once must not take the singer away from every room after it.
    await toVideo.click();
    await expect(toSinger).toBeVisible();
    await page.reload();
    await goIn(page);
    await expect(toVideo).toBeVisible();
    await expect.poll(async () => (await screen.boundingBox())?.width).toBe(small);
  });
}

test("a room without videos has nothing to turn away from", async ({ page }) => {
  await openEvening(page, { current: song("house", "singer_solo"), performances: { house: HOUSE_SONG } });
  await goIn(page);
  await expect(page.getByRole("button", { name: "Bàn", exact: true })).toBeVisible();
  for (const name of ["Ca sĩ", "Video"]) await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
});

/** Browsers round the edges of a box. */
const WHOLE = 0.99;

for (const width of [360, 390]) {
  test(`every action can be reached without scrolling at ${width}`, async ({ page }, info) => {
    test.skip(info.project.name === "desktop", "the bar has one row there");
    await page.setViewportSize({ width, height: 780 });
    await openEvening(page, { current: song("house", "singer_solo") });
    await goIn(page);
    const actions = page.locator(".action");
    await expect(actions.filter({ hasText: "Nhấp môi" })).toBeInViewport({ ratio: WHOLE });
    for (const action of await actions.all()) {
      await expect(action).toBeInViewport({ ratio: WHOLE });
      expect((await action.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `test-results/actions-${width}.png` });
  });
}

test("a video that loads slowly is not called blocked", async ({ page }) => {
  await openEvening(page, { current: song("youtube", "big_screen"), isVideoSlow: true });
  await goIn(page);
  await expect(page.locator(".screen iframe")).toBeVisible();
  // Longer than the lounge waits before it asks the guest for a press.
  await page.waitForTimeout(7_000);
  await expect(page.getByText(/Bấm nút phát/)).toBeHidden();
});

test("the next segment comes in time without a connection", async ({ page }) => {
  const next = { ...song("house", "singer_solo", -4_000) };
  const backend = await openEvening(page, { next });
  await goIn(page);
  await backend.disconnect();
  await expect(page.getByRole("heading", { name: HOUSE_SONG.title })).toBeVisible({ timeout: 8_000 });
  // By then the browser has come back on its own, with the same admission.
  await expect.poll(() => backend.connections).toBeGreaterThan(1);
  expect(backend.requests.filter((request) => request.endsWith("/admissions"))).toHaveLength(1);
});

test("an instance that has not heard of the show yet is not the end", async ({ page }) => {
  const backend = await openEvening(page, { instancesBehind: 1 });
  await goIn(page);
  await expect(page.getByText("128 khách")).toBeAttached();
  expect(backend.connections).toBe(2);
});

test("a video that cannot be embedded is replaced by the band", async ({ page }) => {
  const backend = await openEvening(page, { current: song("youtube", "big_screen"), youTubeError: 150 });
  await goIn(page);
  await expect(page.getByText(/ban nhạc chơi thay/)).toBeVisible();
  await expect(page.locator(".screen")).toBeHidden();
  const failures = () => backend.messages("playback_report").filter((report) => report.data.playerState === "failed");
  await expect.poll(() => failures()[0]?.data.errorCode).toBe("embed_disabled");
});

test("a guest may pause, and come back to the show", async ({ page }) => {
  const backend = await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  await expect.poll(() => backend.messages("playback_report").at(-1)?.data.playerState).toBe("playing");
  await player(page, (current) => current.press(false));
  const back = page.getByRole("button", { name: "Quay lại đêm diễn" });
  await expect(back).toBeVisible();
  await expect
    .poll(() => backend.messages("playback_report").at(-1)?.data)
    .toMatchObject({ playerState: "paused", isFollowingShow: false });
  expect(await player(page, (current) => current.calls.filter((call) => call.startsWith("seek")).length)).toBe(0);
  await back.click();
  await expect(back).toBeHidden();
  await expect
    .poll(() => backend.messages("playback_report").at(-1)?.data)
    .toMatchObject({ playerState: "playing", isFollowingShow: true });
});

test("a mouse over a running video brings up no buttons, until the guest needs them", async ({ page }) => {
  await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  const isReached = () =>
    page.evaluate(() => {
      const frame = document.querySelector(".screen iframe");
      const { height, left, top, width } = frame?.getBoundingClientRect() ?? new DOMRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === frame;
    });
  await expect(page.locator(".screen")).toHaveAttribute("data-mouse-passes");
  await expect.poll(isReached).toBe(false);

  // Whoever stopped the video can start it again.
  await player(page, (current) => current.press(false));
  await expect.poll(isReached).toBe(true);
  await page.getByRole("button", { name: "Quay lại đêm diễn" }).click();
  await expect.poll(isReached).toBe(false);

  // An advertisement lets the song stand still, and may have a button to skip it.
  await player(page, (current) => current.advertise());
  await expect.poll(isReached).toBe(true);
});

test("a guest can have the buttons of the player back, also the next time", async ({ page }) => {
  await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  const screen = page.locator(".screen");
  await expect(screen).toHaveAttribute("data-mouse-passes");
  await page.locator(".actions").getByRole("button", { name: "Âm thanh" }).click();
  const choice = page.getByRole("checkbox", { name: /Hiện nút điều khiển/ });
  await choice.check();
  await expect(screen).not.toHaveAttribute("data-mouse-passes");
  await page.reload();
  await goIn(page);
  await page.waitForTimeout(1_500);
  await expect(screen).not.toHaveAttribute("data-mouse-passes");
});

test("videos show no captions until a guest asks for them, also the next time", async ({ page }) => {
  await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  const captions = () => player(page, (current) => current.calls.filter((call) => call.startsWith("captions")).at(-1));
  await expect(page.locator(".screen iframe")).toBeVisible();
  await expect.poll(captions).toBe("captions off");
  await page.locator(".actions").getByRole("button", { name: "Âm thanh" }).click();
  const choice = page.getByRole("checkbox", { name: "Hiện phụ đề của video" });
  await choice.check();
  await expect.poll(captions).toBe("captions vi");
  await page.reload();
  await goIn(page);
  await expect(page.locator(".screen iframe")).toBeVisible();
  await expect.poll(captions).toBe("captions vi");
});

test("a guest may look around in the song without being pulled back", async ({ page }) => {
  await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  await page.waitForTimeout(3_500);
  await player(page, (current) => current.seekTo(100));
  await expect(page.getByRole("button", { name: "Quay lại đêm diễn" })).toBeVisible();
});

test("a correction from the backend moves the player to the right place", async ({ page }) => {
  const backend = await openEvening(page, { current: song("youtube", "big_screen") });
  await goIn(page);
  await expect.poll(() => backend.messages("playback_report").length).toBeGreaterThan(1);
  const now = Date.now();
  backend.send({
    type: "playback_instruction",
    serverTimeMilliseconds: now,
    data: { action: "seek", segmentId: "song-youtube", positionMilliseconds: 40_000, atServerTimeMilliseconds: now - 1_000 },
  });
  const soughtTo = async () => Number((await player(page, (current) => current.calls.at(-1) ?? "")).replace("seek ", ""));
  // Ten seconds into the video, forty into the song, and one on the way.
  await expect.poll(async () => Math.abs((await soughtTo()) - 51)).toBeLessThan(0.7);
  await expect(page.getByRole("button", { name: "Quay lại đêm diễn" })).toBeHidden();
});

test("gestures reach the backend, and the light stays on until pressed again", async ({ page }) => {
  const backend = await openEvening(page, { current: song("house", "singer_solo") });
  await goIn(page);
  await page.getByRole("button", { name: "Vỗ tay" }).click();
  const light = page.getByRole("button", { name: "Bật đèn" });
  await light.click();
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await light.click();
  await expect
    .poll(() => backend.messages("gesture").map(({ data }) => data))
    .toEqual([{ key: "clap" }, { key: "phone_light", isActive: true }, { key: "phone_light", isActive: false }]);
  // Clinking glasses needs somebody to clink with.
  await expect(page.getByRole("button", { name: "Cụng ly" })).toHaveCount(0);
});

test("chat: say, hear, be refused, report, and silence in the dark", async ({ page }) => {
  const backend = await openEvening(page);
  await goIn(page);
  await page.getByRole("button", { name: "Trò chuyện" }).click();
  await page.getByPlaceholder("Nhắn vài lời…").fill("Chào cả nhà");
  await page.getByRole("button", { name: "Gửi" }).click();
  await expect.poll(() => backend.messages("chat_message")[0]?.data).toMatchObject({ scope: "area", text: "Chào cả nhà" });

  const time = () => ({ serverTimeMilliseconds: Date.now() });
  const entry = {
    chatMessageId: "m1",
    scope: "area",
    guestId: "b",
    displayName: "Bình",
    text: "<b>Bài này hay quá</b>",
    sentAtMilliseconds: Date.now(),
  } as const;
  backend.send({ type: "chat_message", ...time(), data: entry });
  backend.send({
    type: "chat_message",
    ...time(),
    data: { ...entry, chatMessageId: "m2", guestId: GUEST_ID, displayName: "An", text: "Ừ" },
  });
  // The words are shown as they are, never as markup.
  await expect(page.getByText("<b>Bài này hay quá</b>")).toBeVisible();
  await expect(page.getByLabel(/Tùy chọn cho tin của/)).toHaveCount(1);

  await page.getByLabel("Tùy chọn cho tin của Bình").click();
  await page.getByRole("button", { name: "Báo cáo: Quấy rối" }).click();
  await expect.poll(() => backend.requests).toContain("POST /chat-reports");

  backend.send({ type: "chat_rejected", ...time(), data: { clientMessageId: "x", reason: "contains_link" } });
  backend.send({ type: "chat_removed", ...time(), data: { chatMessageIds: ["m1"] } });
  await expect(page.getByText("<b>Bài này hay quá</b>")).toHaveCount(0);

  backend.change({ segmentId: "dark", kind: "blackout", startsAtMilliseconds: Date.now() });
  await expect(page.getByRole("complementary")).toBeHidden();
  backend.change({ segmentId: "talk", kind: "interlude", startsAtMilliseconds: Date.now() });
  await expect(page.getByRole("complementary")).toBeVisible();
});

test("a simulated guest never passes for a person", async ({ page }, info) => {
  const backend = await openEvening(page);
  await goIn(page);
  const time = () => ({ serverTimeMilliseconds: Date.now() });
  backend.send({ type: "room_pulse", ...time(), data: { audienceCount: 24, companionCount: 20, gestures: {} } });
  await expect(page.locator(".roomHeader .count")).toHaveText("4 khách, 20 giả lập");
  // The count of the moment before they came in.
  backend.send({ type: "room_pulse", ...time(), data: { audienceCount: 20, companionCount: 20, gestures: {} } });
  await expect(page.locator(".roomHeader .count")).toHaveText("1 khách, 20 giả lập");
  await page.getByRole("button", { name: "Trò chuyện" }).click();
  const entry = { scope: "area", guestId: "b", sentAtMilliseconds: Date.now() } as const;
  backend.send({
    type: "chat_message",
    ...time(),
    data: { ...entry, chatMessageId: "m1", displayName: "Bình", text: "Chào nha" },
  });
  backend.send({
    type: "chat_message",
    ...time(),
    data: { ...entry, chatMessageId: "m2", guestId: "c", displayName: "Hạt Dẻ", text: "Chào bạn nha", isCompanion: true },
  });
  await expect(page.locator(".chat li")).toHaveText([/^Bình Chào nha/, /^Hạt Dẻ giả lập Chào bạn nha$/]);
  // Nobody can be reported who only says what was written for them.
  await expect(page.getByLabel(/Tùy chọn cho tin của/)).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/simulated-guests-${info.project.name}.png` });

  backend.send({ type: "room_pulse", ...time(), data: { audienceCount: 5, gestures: {} } });
  await expect(page.locator(".roomHeader .count")).toHaveText("5 khách");
});

test("a guest without the right to chat is asked for a code", async ({ page }) => {
  await openEvening(page, { canChat: false });
  await goIn(page);
  await page.getByRole("button", { name: "Trò chuyện" }).click();
  await expect(page.getByPlaceholder("Mã mời")).toBeVisible();
  await expect(page.getByPlaceholder("Nhắn vài lời…")).toHaveCount(0);
});

for (const hasVoice of [true, false]) {
  test(`a table ${hasVoice ? "can" : "cannot"} talk when the house has ${hasVoice ? "" : "no "}voice`, async ({ page }) => {
    const backend = await openEvening(page, { hasVoice });
    await goIn(page);
    backend.send({
      type: "table",
      serverTimeMilliseconds: Date.now(),
      data: {
        table: {
          tableId: "t",
          tableNumber: 7,
          position: "middle",
          seats: [{ chairNumber: 1, guestId: GUEST_ID, displayName: "An" }],
        },
      },
    });
    await page.locator(".actions").getByRole("button", { name: "Bàn" }).click();
    await expect(page.getByRole("complementary")).toContainText("7");
    await expect(page.getByRole("button", { name: "Vào voice của bàn" })).toHaveCount(hasVoice ? 1 : 0);
  });
}

test("a song can be asked for", async ({ page }) => {
  const backend = await openEvening(page);
  await goIn(page);
  await page.getByRole("button", { name: "Xin bài" }).click();
  await expect(page.getByText("2 người xin")).toBeVisible();
  await page.getByLabel("Đề tặng").selectOption({ label: "Gửi bạn bè" });
  await page.getByRole("button", { name: "Xin bài này" }).click();
  await expect.poll(() => backend.requests).toContain(`PUT /shows/${SHOW_ID}/song-request`);
});

test("nobody is let in before the doors open", async ({ page }) => {
  await openEvening(page, { current: { kind: "closed", endsAtMilliseconds: Date.parse("2030-01-02T20:10:00+07:00") } });
  await expect(page.getByText("Mở cửa lúc 20:10")).toBeVisible();
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toHaveCount(0);
});

test("the room can be used with the keyboard and with less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const backend = await openEvening(page, { current: song("house", "singer_solo") });
  await page.getByLabel("Tên của bạn").focus();
  await page.keyboard.press("Enter");
  const clap = page.getByRole("button", { name: "Vỗ tay" });
  await clap.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => backend.messages("gesture").length).toBe(1);
});

test("the bar stays above the line at the bottom of a phone without a home button", async ({ context, page }) => {
  const insets = { top: 47, bottom: 34 };
  await page.setViewportSize({ width: 390, height: 844 });
  const backend = await openEvening(page);
  const devTools = await context.newCDPSession(page);
  await devTools.send("Emulation.setSafeAreaInsetsOverride", { insets });
  await goIn(page);
  backend.change(song("youtube", "big_screen"));
  await expect(page.locator(".screen iframe")).toBeVisible();
  for (const isDockOpen of [false, true]) {
    if (isDockOpen) await page.getByRole("button", { name: "Trò chuyện" }).click();
    const room = await page.locator(".visit").boundingBox();
    expect(room).toMatchObject({ y: insets.top, height: 844 - insets.top - insets.bottom });
    await expect.poll(() => coveredBy(page)).toEqual([]);
  }
});
