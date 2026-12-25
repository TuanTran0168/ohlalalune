import type { TableView } from "@ohlalalune/contracts";
import { expect, type Page, test } from "@playwright/test";

import { goIn, GUEST_ID, openEvening } from "../browser/pretendedBackend";

/** One frame that comes late is not seen; a longer pause is. */
const LONGEST_PAUSE = 50;
/** The browser opens the loudspeaker for the first time, before the door begins to move. */
const LONGEST_PAUSE_AT_THE_DOOR = 200;
const LOOK_BEFORE = 200;
const LOOK_AFTER = 1_200;
/** The page itself has been read and painted, and the guest looks at the door. */
const AT_THE_DOOR = 1_500;

/** The longest time between two frames while something changes. */
async function longestPause(page: Page, change: () => unknown): Promise<number> {
  await page.evaluate(() => {
    const watch = window as unknown as { pauses: number[]; isWatching: boolean };
    watch.pauses = [];
    watch.isWatching = true;
    let previous = performance.now();
    const step = () => {
      const now = performance.now();
      watch.pauses.push(now - previous);
      previous = now;
      if (watch.isWatching) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await page.waitForTimeout(LOOK_BEFORE);
  await change();
  await page.waitForTimeout(LOOK_AFTER);
  return page.evaluate(() => {
    const watch = window as unknown as { pauses: number[]; isWatching: boolean };
    watch.isWatching = false;
    return Math.max(...watch.pauses.slice(1));
  });
}

test("nothing stops for a moment when something changes", async ({ page }) => {
  const now = Date.now();
  const backend = await openEvening(page, {
    current: {
      segmentId: "song",
      kind: "song",
      performanceId: "house",
      stagingMode: "singer_solo",
      startsAtMilliseconds: now - 20_000,
      endsAtMilliseconds: now + 300_000,
    },
  });
  const press = (name: string) => () => page.getByRole("button", { name, exact: true }).click();
  const sit = (position: TableView["position"], chairNumber: number) => () => {
    const table: TableView = {
      tableId: "table-1",
      tableNumber: 3,
      position,
      seats: [{ chairNumber, guestId: GUEST_ID, displayName: "An" }],
    };
    backend.send({ type: "table", serverTimeMilliseconds: Date.now(), data: { table } });
  };
  const changes: [string, () => unknown][] = [
    ["clapping", press("Vỗ tay")],
    ["opening a panel", press("Trò chuyện")],
    ["closing it", press("Đóng")],
    ["sitting down at a table", sit("middle", 1)],
    ["another chair", sit("middle", 4)],
    ["nearer to the stage", sit("near_stage", 4)],
    [
      "a video begins",
      () =>
        backend.change({
          segmentId: "video",
          kind: "song",
          performanceId: "youtube",
          stagingMode: "singer_beside_screen",
          startsAtMilliseconds: Date.now(),
          endsAtMilliseconds: Date.now() + 90_000,
        }),
    ],
  ];
  await page.waitForTimeout(AT_THE_DOOR);
  const look = async (name: string, change: () => unknown, longest: number) => {
    const pause = await longestPause(page, change);
    console.log(`     ${name}: ${pause.toFixed(0)} ms`);
    expect.soft(pause, name).toBeLessThan(longest);
  };
  await look("coming in", () => goIn(page), LONGEST_PAUSE_AT_THE_DOOR);
  for (const [name, change] of changes) await look(name, change, LONGEST_PAUSE);
});
