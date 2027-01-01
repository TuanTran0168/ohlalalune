import { type APIRequestContext, expect, test } from "@playwright/test";

import type { Season } from "@/api/director";

import { openOffice } from "./office";

const EVERY_SEASON = ["christmas", "tet", "mid_autumn", "valentine", "womens_day", "summer", "halloween", "daisies"];

const keysOf = async (request: APIRequestContext): Promise<string[]> => {
  const answer = await request.get("/api/v1/seasons");
  return ((await answer.json()) as { seasons: Season[] }).seasons.map(({ seasonKey }) => seasonKey);
};

test("a season that a manager turns off is gone from the calendar until it is on again", async ({ browser, request }) => {
  const office = await openOffice(browser);
  await office.getByRole("tab", { name: "Theo mùa" }).click();
  const midAutumn = office.getByRole("switch", { name: "Trang trí Trung thu" });
  await expect(midAutumn).toBeChecked();
  expect(new Set(await keysOf(request))).toEqual(new Set(EVERY_SEASON));

  await midAutumn.click();
  await expect(midAutumn).not.toBeChecked();
  // Each Director keeps the switches for a second.
  await expect
    .poll(async () => new Set(await keysOf(request)))
    .toEqual(new Set(EVERY_SEASON.filter((key) => key !== "mid_autumn")));

  await midAutumn.click();
  await expect(midAutumn).toBeChecked();
  await expect.poll(async () => (await keysOf(request)).includes("mid_autumn")).toBe(true);
});
