import { expect, test } from "@playwright/test";

import { openOffice, schedule } from "./office";

/** The one programme that may be sold: the others play videos of YouTube. */
const TITLE = "Đêm nhung đỏ";
/** Two of them fit into the welcome gift. */
const PRICE = 40;
/** The doors are open by then, and the show does not start during the test. */
const STARTS_IN_MILLISECONDS = 10 * 60_000;
const PHONE = { width: 390, height: 780 };

test("a guest with two tickets walks between two evenings", async ({ browser }, info) => {
  const office = await openOffice(browser);
  const scheduleOne = () =>
    schedule(office, {
      title: TITLE,
      startsAtMilliseconds: Date.now() + STARTS_IN_MILLISECONDS,
      tickets: { price: PRICE, capacity: 5 },
    });
  const one = await scheduleOne();
  const two = await scheduleOne();

  const page = await (await browser.newContext({ viewport: PHONE })).newPage();
  await page.goto(`/shows/${one}`);
  await page.getByLabel("Tên của bạn").fill("An");
  await page.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
  await page.getByRole("button", { name: "Mua vé" }).click();
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();
  await page.goto(`/shows/${two}`);
  await page.getByRole("button", { name: "Mua vé" }).click();
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();

  await page.goto("/");
  const own = page.locator("section", { has: page.getByRole("heading", { name: "Vé của bạn" }) });
  await expect(own.getByRole("article")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("tickets.jpg"), type: "jpeg", quality: 75 });
  await own.locator(`a.primary[href="/shows/${one}"]`).click();
  await page.getByRole("button", { name: "Vào thẳng" }).click();

  for (const next of [two, one]) {
    await expect(page.getByText("1 khách", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Phòng", exact: true }).click();
    // The room the guest is in is not on the list, so the other ticket is the only one.
    const tickets = page.locator(".dock section", { has: page.getByRole("heading", { name: "Bạn có vé" }) });
    await tickets.getByRole("button", { name: `Sang phòng ${TITLE}` }).click();
    await expect(page).toHaveURL(new RegExp(next));
    await expect(page.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
  }
  await expect(page.getByText("1 khách", { exact: true })).toBeVisible();
});
