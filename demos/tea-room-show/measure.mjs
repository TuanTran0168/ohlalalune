/**
 * Measures the tea-room show instead of looking at it.
 *
 *   node demos/tea-room-show/measure.mjs [directory-for-screenshots]
 *
 * Claims checked:
 *   1. The house lights really go out: the audience half of the picture is
 *      clearly darker during the blackout than while guests are being seated.
 *   2. The eye is led to the stage: during a song the stage is brighter than
 *      the audience.
 *   3. Every song is audible and none clips.
 *   4. A recording from the viewer's own machine reaches the stage and tints
 *      the room lights.
 *   5. The room holds 60 frames per second and logs no error.
 *
 * WHAT THIS DOES NOT PROVE. A level meter cannot say whether the music is
 * pleasant, and nobody has listened to it here.
 */
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRequire = createRequire(resolve(here, "../../apps/myunivokai-personalization/package.json"));
const { chromium } = appRequire("playwright");

const PAGE_URL = pathToFileURL(resolve(here, "tea-room-show.html")).href;
const SCREENSHOT_DIRECTORY = process.argv[2];
const DESKTOP = { width: 1280, height: 760 };
const PHONE = { width: 400, height: 800 };
const MAXIMUM_BLACKOUT_SHARE = 0.6;
const MINIMUM_AUDIBLE_LEVEL = 0.02;
const CLIPPING_LEVEL = 0.98;
const MAXIMUM_FRAME_MILLISECONDS = 17.5;

const failures = [];
function check(label, passed, detail) {
  console.log(`${passed ? "ok  " : "FAIL"} ${label}: ${detail}`);
  if (!passed) failures.push(label);
}

const browser = await chromium.launch({
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});

async function openRoom(viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  await page.goto(PAGE_URL);
  await page.waitForTimeout(700);
  return { page, errors };
}
const screenshot = (page, name) =>
  SCREENSHOT_DIRECTORY ? page.screenshot({ path: join(SCREENSHOT_DIRECTORY, `${name}.png`) }) : null;

/** Mean luminance of a horizontal band of the canvas, given as height shares. */
const luminance = (page, top, bottom) =>
  page.evaluate(([from, to]) => {
    const source = document.getElementById("scene");
    const probe = document.createElement("canvas");
    probe.width = 80;
    probe.height = 40;
    const context = probe.getContext("2d");
    context.drawImage(source, source.width * 0.2, source.height * from, source.width * 0.6, source.height * (to - from), 0, 0, 80, 40);
    const pixels = context.getImageData(0, 0, 80, 40).data;
    let sum = 0;
    for (let index = 0; index < pixels.length; index += 4)
      sum += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
    const veil = Number(getComputedStyle(document.getElementById("veil")).opacity);
    return (sum / (pixels.length / 4)) * (1 - veil);
  }, [top, bottom]);

const STAGE_BAND = [0.25, 0.62];
const AUDIENCE_BAND = [0.68, 0.85];

/** Jumps straight to one song, so the songs can be measured side by side. */
async function measureSongs(songs) {
  const { page, errors } = await openRoom(DESKTOP);
  await page.click("#tear");
  await page.waitForFunction(() => window.teaRoom.show.phase === "wait");
  for (const song of songs) {
    await page.evaluate((index) => {
      window.teaRoom.show.requested = index;
      window.teaRoom.setPhase("play");
    }, song);
    await page.waitForTimeout(9500);
    const levels = await page.evaluate(async () => {
      const levelSamples = [];
      let peak = 0;
      for (let sample = 0; sample < 70; sample++) {
        levelSamples.push(window.teaRoom.level());
        peak = Math.max(peak, window.teaRoom.outputPeak());
        await new Promise((done) => setTimeout(done, 40));
      }
      return { peak, mean: levelSamples.reduce((sum, value) => sum + value, 0) / levelSamples.length };
    });
    check(`song ${song + 1} is audible`, levels.mean > MINIMUM_AUDIBLE_LEVEL, `mean ${levels.mean.toFixed(3)}`);
    check(`song ${song + 1} does not clip`, levels.peak < CLIPPING_LEVEL, `output peak ${levels.peak.toFixed(3)}`);
    const stage = await luminance(page, ...STAGE_BAND);
    const audience = await luminance(page, ...AUDIENCE_BAND);
    check(`song ${song + 1} leads the eye to the stage`, stage > audience, `stage ${stage.toFixed(1)}, audience ${audience.toFixed(1)}`);
    if (song === 2) {
      await page.click("#phone");
      await page.waitForTimeout(1500);
    }
    await screenshot(page, `5-song-${song + 1}`);
  }
  await page.evaluate(() => window.teaRoom.setPhase("applause"));
  await page.waitForTimeout(1500);
  await screenshot(page, "6-applause");
  await page.evaluate(() => window.teaRoom.setPhase("outro"));
  await page.waitForSelector("#keepsake[open]");
  check(`no error in songs ${songs.map((song) => song + 1)}`, errors.length === 0, errors.join(" | ") || "none");
  await page.close();
}

async function measureOpening() {
  const { page, errors } = await openRoom(DESKTOP);
  await screenshot(page, "1-street");
  await page.click("#tear");
  await page.waitForFunction(() => window.teaRoom.show.phase === "wait");
  await page.waitForTimeout(3500);
  await screenshot(page, "2-seated");
  const seated = await luminance(page, ...AUDIENCE_BAND);
  await page.click("#startNow");
  await page.waitForTimeout(3000);
  await screenshot(page, "3-blackout");
  const blackout = await luminance(page, ...AUDIENCE_BAND);
  check("house lights go out", blackout < seated * MAXIMUM_BLACKOUT_SHARE, `${seated.toFixed(1)} -> ${blackout.toFixed(1)}`);
  await page.waitForFunction(() => window.teaRoom.show.phase === "walkOn");
  await page.waitForTimeout(2600);
  await screenshot(page, "4-walk-on");
  await page.waitForFunction(() => window.teaRoom.show.phase === "play", null, { timeout: 10000 });
  check("no error in the opening", errors.length === 0, errors.join(" | ") || "none");
  return page;
}

/** Runs after the parallel part, alone, so the other pages cannot slow it. */
async function measureFrameTime(page) {
  await page.bringToFront();
  const frameMilliseconds = await page.evaluate(
    () => new Promise((done) => {
      const FRAMES = 180;
      let count = 0;
      const started = performance.now();
      const step = () => (++count === FRAMES ? done((performance.now() - started) / FRAMES) : requestAnimationFrame(step));
      requestAnimationFrame(step);
    }),
  );
  check("frame time", frameMilliseconds < MAXIMUM_FRAME_MILLISECONDS, `${frameMilliseconds.toFixed(2)} ms`);
}

async function measurePhone() {
  const { page, errors } = await openRoom(PHONE);
  await screenshot(page, "8-phone-street");
  await page.click("#tear");
  await page.waitForFunction(() => window.teaRoom.show.phase === "wait");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("no sideways scroll on a phone", overflow <= 0, `${overflow}px`);

  /* A blue test recording made in the browser, so no media file is committed. */
  const bytes = await page.evaluate(async () => {
    const source = document.createElement("canvas");
    source.width = 640;
    source.height = 360;
    const context = source.getContext("2d");
    const recorder = new MediaRecorder(source.captureStream(30), { mimeType: "video/webm" });
    const chunks = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.start();
    for (let index = 0; index < 90; index++) {
      context.fillStyle = "#1030e0";
      context.fillRect(0, 0, 640, 360);
      context.fillStyle = "#fff";
      context.fillRect(index * 6, 150, 60, 60);
      await new Promise(requestAnimationFrame);
    }
    await new Promise((done) => { recorder.onstop = done; recorder.stop(); });
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())];
  });
  await page.setInputFiles("#videoFile", { name: "ban-thu.webm", mimeType: "video/webm", buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => window.teaRoom.show.videoLevel > 0.8, null, { timeout: 25000 });
  const light = await page.evaluate(() => window.teaRoom.show.light.map(Math.round));
  check("the recording tints the room", light[2] > light[0], `rgb ${light.join(",")}`);
  await screenshot(page, "9-phone-recording");
  await page.waitForFunction(() => window.teaRoom.show.phase === "applause", null, { timeout: 15000 });
  await page.waitForFunction(() => window.teaRoom.show.phase === "play", null, { timeout: 15000 });
  await page.waitForTimeout(6000);
  await screenshot(page, "10-phone-song");
  check("no error on a phone", errors.length === 0, errors.join(" | ") || "none");
  await page.close();
}

const [openingPage] = await Promise.all([measureOpening(), measureSongs([0]), measureSongs([1, 2]), measurePhone()]);
await measureFrameTime(openingPage);
await browser.close();
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("all checks passed");
