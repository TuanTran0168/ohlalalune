import { SCENERIES as SCENERY_CATALOGUE, THEMES } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import { goIn, openEvening, type SceneryKey } from "../browser/pretendedBackend";

const SCENERIES = SCENERY_CATALOGUE.map(({ key }) => key as SceneryKey);
const STAGE = [0.2, 0.62] as const;
const AUDIENCE = [0.7, 0.85] as const;
const SLOWEST_MEAN_FRAME = 17.5;
const DARKEST_SHARE = 0.6;
const AUDIBLE = 0.01;

/** Mean brightness, 0 to 255, of a band of the picture given as shares of its height. */
const brightness = (page: Page, [from, to]: readonly [number, number]) =>
  page.evaluate(
    ([top, bottom]) => {
      const source = document.querySelector("canvas");
      const probe = document.createElement("canvas");
      probe.width = 80;
      probe.height = 40;
      const paint = probe.getContext("2d");
      if (!source || !paint) throw new Error("nothing is drawn");
      const { height, width } = source;
      paint.drawImage(source, width * 0.2, height * top, width * 0.6, height * (bottom - top), 0, 0, 80, 40);
      const { data } = paint.getImageData(0, 0, 80, 40);
      let sum = 0;
      for (let index = 0; index < data.length; index += 4) {
        sum += 0.2126 * (data[index] ?? 0) + 0.7152 * (data[index + 1] ?? 0) + 0.0722 * (data[index + 2] ?? 0);
      }
      return sum / (data.length / 4);
    },
    [from, to] as const,
  );

const meanFrame = (page: Page, frames: number) =>
  page.evaluate(
    (count) =>
      new Promise<number>((done) => {
        const startedAt = performance.now();
        let seen = 0;
        const step = () => {
          seen += 1;
          if (seen === count) done((performance.now() - startedAt) / count);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    frames,
  );

const A_DAY = 86_400_000;

const [USUAL_THEME, ...OTHER_THEMES] = THEMES.map(({ key }) => key);
/** A theme lies over every place in the same way, so each is measured where there is the most to draw. */
const BUSIEST: SceneryKey[] = ["rainy_rooftop", "neon_club"];
const CASES = [
  ...SCENERIES.map((sceneryKey) => ({ sceneryKey, themeKey: USUAL_THEME })),
  ...OTHER_THEMES.flatMap((themeKey) => BUSIEST.map((sceneryKey) => ({ sceneryKey, themeKey }))),
];

for (const { sceneryKey, themeKey } of CASES) {
  test(`${sceneryKey} in ${themeKey}: smooth, dark when it should be, bright where the singer is, and audible`, async ({
    page,
  }, info) => {
    // Listens beside the speakers of the page.
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect as (this: AudioNode, ...parameters: unknown[]) => unknown;
      AudioNode.prototype.connect = function (this: AudioNode, ...parameters: unknown[]) {
        if (parameters[0] instanceof AudioDestinationNode) {
          const ear = this.context.createAnalyser();
          (window as unknown as { ears: AnalyserNode[] }).ears = [
            ...((window as unknown as { ears?: AnalyserNode[] }).ears ?? []),
            ear,
          ];
          connect.call(this, ear);
        }
        return connect.apply(this, parameters);
      } as typeof AudioNode.prototype.connect;
    });
    // Decorated, because that is the most there is to draw.
    const season = { seasonKey: "christmas" as const, startsAtMilliseconds: 0, endsAtMilliseconds: Date.now() + A_DAY };
    const backend = await openEvening(page, {
      sceneryKey,
      seasons: [season],
      themes: [{ themeKey, startsAtMilliseconds: 0 }],
    });
    await goIn(page);
    await page.waitForTimeout(1_500);
    const seated = await brightness(page, AUDIENCE);

    backend.change({ segmentId: "dark", kind: "blackout", startsAtMilliseconds: Date.now() });
    await page.waitForTimeout(3_000);
    const dark = await brightness(page, AUDIENCE);

    const now = Date.now();
    backend.change({
      segmentId: "song",
      kind: "song",
      performanceId: "house",
      stagingMode: "singer_solo",
      startsAtMilliseconds: now,
      endsAtMilliseconds: now + 90_000,
    });
    await page.waitForTimeout(3_000);
    const frame = await meanFrame(page, 180);
    const [stage, audience] = [await brightness(page, STAGE), await brightness(page, AUDIENCE)];
    const loudness = await page.evaluate(async () => {
      const ears = (window as unknown as { ears?: AnalyserNode[] }).ears ?? [];
      let peak = 0;
      for (let sample = 0; sample < 40; sample += 1) {
        for (const ear of ears) {
          const wave = new Float32Array(ear.fftSize);
          ear.getFloatTimeDomainData(wave);
          for (const value of wave) peak = Math.max(peak, Math.abs(value));
        }
        await new Promise((done) => setTimeout(done, 40));
      }
      return peak;
    });
    const line = `frame ${frame.toFixed(1)} ms, audience ${seated.toFixed(0)} -> ${dark.toFixed(0)}, stage ${stage.toFixed(0)} against ${audience.toFixed(0)}, loudest ${loudness.toFixed(2)}`;
    console.log(`     ${sceneryKey} in ${themeKey}: ${line}`);
    info.annotations.push({ type: "measured", description: line });

    expect.soft(frame).toBeLessThan(SLOWEST_MEAN_FRAME);
    expect.soft(dark).toBeLessThan(seated * DARKEST_SHARE);
    expect.soft(stage).toBeGreaterThan(audience);
    expect.soft(loudness).toBeGreaterThan(AUDIBLE);
    expect.soft(loudness).toBeLessThan(0.99);
  });
}
