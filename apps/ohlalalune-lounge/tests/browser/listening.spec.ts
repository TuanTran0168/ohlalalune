import { expect, type Page, test } from "@playwright/test";

import { goIn, HOUSE_SONG, openEvening, YOUTUBE_SONG } from "./pretendedBackend";

const RECORDING = { ...HOUSE_SONG, source: { kind: "licensed_audio" as const, url: "/pretended/recording.wav" } };
const RECORDING_SECONDS = 20;
const SAMPLE_RATE = 8_000;

interface Watched {
  ears: AnalyserNode[];
  mediaKeys: Record<string, (() => void) | null>;
  awake: { isAwake: boolean };
}

const during = (performanceId: string) => ({
  kind: "song" as const,
  performanceId,
  stagingMode: performanceId === "youtube" ? ("big_screen" as const) : ("singer_solo" as const),
  startsAtMilliseconds: Date.now() - 5_000,
  endsAtMilliseconds: Date.now() + 90_000,
});

/** Lets the test hear the room, press the keys of a headset and see the wake lock. */
async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const watched: Watched = { ears: [], mediaKeys: {}, awake: { isAwake: false } };
    Object.assign(window, { watched });
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        const ear = this.context.createAnalyser();
        ear.fftSize = 8192;
        watched.ears.push(ear);
        connect.call(this, ear);
      }
      return connect.apply(this, to);
    } as AudioNode["connect"];
    navigator.mediaSession.setActionHandler = (action, handler) => {
      watched.mediaKeys[action] = handler as (() => void) | null;
    };
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: () => {
          watched.awake.isAwake = true;
          return Promise.resolve({
            released: false,
            release: () => {
              watched.awake.isAwake = false;
              return Promise.resolve();
            },
          });
        },
      },
    });
  });
}

const loudness = (page: Page) =>
  page.evaluate(() => {
    const samples = new Float32Array(8192);
    let sum = 0;
    for (const ear of (window as unknown as { watched: Watched }).watched.ears) {
      ear.getFloatTimeDomainData(samples);
      for (const sample of samples) sum += sample * sample;
    }
    return Math.sqrt(sum / samples.length);
  });

const pressMediaKey = (page: Page, key: string) =>
  page.evaluate((name) => (window as unknown as { watched: Watched }).watched.mediaKeys[name]?.(), key);
const isAwake = (page: Page) => page.evaluate(() => (window as unknown as { watched: Watched }).watched.awake.isAwake);
const playerCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { player?: { calls: string[] } }).player?.calls ?? []);

/** A quiet tone, so that no file has to be kept. */
function toneFile(): Buffer {
  const samples = RECORDING_SECONDS * SAMPLE_RATE;
  const file = Buffer.alloc(44 + samples * 2);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + samples * 2, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(SAMPLE_RATE, 24);
  file.writeUInt32LE(SAMPLE_RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write("data", 36);
  file.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index += 1) file.writeInt16LE(Math.sin(index / 4) * 8_000, 44 + index * 2);
  return file;
}

const openSound = async (page: Page) => {
  await page.getByRole("button", { name: "Âm thanh" }).click();
  return { music: page.getByRole("slider", { name: "Tiếng nhạc" }), room: page.getByRole("slider", { name: "Tiếng phòng" }) };
};

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await watch(page);
});

test("music and room have a volume of their own", async ({ page }) => {
  await openEvening(page, { current: during("house") });
  await goIn(page);
  const { music, room } = await openSound(page);
  await room.fill("0");
  await expect.poll(() => loudness(page), { message: "the band plays on" }).toBeGreaterThan(0.005);
  await music.fill("0");
  await expect.poll(() => loudness(page), { message: "nothing is left", timeout: 10_000 }).toBeLessThan(0.000_1);
  await room.fill("100");
  await page.getByRole("button", { name: "Tắt tiếng" }).click();
  await expect.poll(() => loudness(page)).toBeLessThan(0.000_1);
});

test("the volume of the player follows, and is remembered", async ({ page }) => {
  await openEvening(page, { current: during("youtube") });
  await goIn(page);
  await expect(page.getByRole("heading", { name: YOUTUBE_SONG.title })).toBeVisible();
  const { music } = await openSound(page);
  await music.fill("40");
  await expect.poll(() => playerCalls(page)).toContain("volume 40");
  await page.reload();
  await goIn(page);
  await expect.poll(() => playerCalls(page)).toContain("volume 40");
  await page.getByRole("button", { name: "Tắt tiếng" }).click();
  expect((await playerCalls(page)).at(-1)).toBe("mute");
});

test("a headset makes the room silent, and the show goes on", async ({ page }) => {
  await openEvening(page, { current: during("house") });
  await goIn(page);
  await expect.poll(() => page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe(HOUSE_SONG.title);
  await pressMediaKey(page, "pause");
  await expect(page.getByRole("button", { name: "Bật tiếng" })).toBeVisible();
  await pressMediaKey(page, "play");
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
});

test("a phone call stops a recording until the guest wants it back", async ({ page }) => {
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      (window as unknown as { recording: HTMLMediaElement }).recording = this;
      return play.call(this);
    };
  });
  await page.route("**/pretended/recording.wav", (route) => route.fulfill({ contentType: "audio/wav", body: toneFile() }));
  const backend = await openEvening(page, { current: during("own"), performances: { own: RECORDING } });
  await goIn(page);
  await expect.poll(() => backend.messages("playback_report").at(-1)?.data.playerState).toBe("playing");
  const element = () => page.evaluate(() => (window as unknown as { recording: HTMLMediaElement }).recording.paused);
  await page.evaluate(() => (window as unknown as { recording: HTMLMediaElement }).recording.pause());
  await expect
    .poll(() => backend.messages("playback_report").at(-1)?.data)
    .toMatchObject({ playerState: "paused", isFollowingShow: false });
  expect(await element()).toBe(true);
  await page.getByRole("button", { name: "Quay lại đêm diễn" }).click();
  await expect.poll(element).toBe(false);
  await expect(page.getByRole("button", { name: "Quay lại đêm diễn" })).toHaveCount(0);
});

test("the screen stays on while there is something to hear", async ({ page }) => {
  const backend = await openEvening(page, { current: during("house") });
  await goIn(page);
  await expect.poll(() => isAwake(page)).toBe(true);
  await openSound(page);
  await page.getByRole("checkbox", { name: "Giữ màn hình sáng" }).uncheck();
  await expect.poll(() => isAwake(page)).toBe(false);
  await page.getByRole("checkbox", { name: "Giữ màn hình sáng" }).check();
  await expect.poll(() => isAwake(page)).toBe(true);
  backend.change({ segmentId: "end", kind: "finished", startsAtMilliseconds: Date.now() });
  await expect.poll(() => isAwake(page)).toBe(false);
});

test("the music goes out at the chosen time, and comes back when it is wanted", async ({ page }) => {
  await page.clock.install();
  await openEvening(page, { current: { ...during("house"), endsAtMilliseconds: Date.now() + 3_600_000 } });
  await goIn(page);
  await openSound(page);
  await page.getByRole("button", { name: "30 phút" }).click();
  await expect(page.getByText(/Nhạc tắt dần lúc \d\d:\d\d/)).toBeVisible();
  await page.reload();
  await goIn(page);
  await openSound(page);
  await expect(page.getByText(/Nhạc tắt dần lúc/), "a new visit keeps the hour").toBeVisible();
  await page.getByRole("button", { name: "Bỏ hẹn giờ" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/sleep-${test.info().project.name}.png` });
  await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  await page.clock.fastForward(31 * 60_000);
  await expect(page.getByText("Nhạc đã tắt theo giờ hẹn")).toBeVisible();
  await expect.poll(() => loudness(page)).toBeLessThan(0.000_1);
  await expect.poll(() => isAwake(page), { message: "the phone may sleep too" }).toBe(false);
  await page.getByRole("button", { name: "Bật tiếng" }).click();
  await expect.poll(() => loudness(page)).toBeGreaterThan(0.000_5);
  await expect.poll(() => isAwake(page)).toBe(true);
});

test("the panel of the sound leaves the player free", async ({ page }) => {
  await openEvening(page, { current: during("youtube") });
  await goIn(page);
  await openSound(page);
  const [player, panel] = await Promise.all([
    page.locator(".screen").boundingBox(),
    page.getByRole("complementary", { name: "Âm thanh" }).boundingBox(),
  ]);
  if (!player || !panel) throw new Error("both must be visible");
  const isApart = panel.x >= player.x + player.width || panel.y >= player.y + player.height;
  expect(isApart).toBe(true);
  await page.screenshot({ path: `test-results/sound-${test.info().project.name}.png` });
});
