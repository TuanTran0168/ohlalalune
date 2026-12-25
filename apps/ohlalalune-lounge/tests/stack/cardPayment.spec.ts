import { expect, test } from "@playwright/test";

import { openOffice, schedule, slipOf } from "./office";

const TITLE = "Đêm nhung đỏ";
const PRICE_VND = 120_000;
/** The doors are open by then, and the show does not start during the test. */
const STARTS_IN_MILLISECONDS = 10 * 60_000;

test("a ticket is paid by card, and the money goes back when the evening is cancelled", async ({ browser }, info) => {
  const office = await openOffice(browser);
  const showId = await schedule(office, {
    title: TITLE,
    startsAtMilliseconds: Date.now() + STARTS_IN_MILLISECONDS,
    tickets: { price: 50, priceVnd: PRICE_VND, capacity: 1 },
  });
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 780 } })).newPage();
  const picture = (name: string) => guest.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 75 });

  await guest.goto(`/shows/${showId}`);
  await guest.getByLabel("Tên của bạn").fill("Chi");
  await guest.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
  const payByCard = guest.getByRole("button", { name: /Trả bằng thẻ, 120\.000/ });
  await expect(payByCard).toBeVisible();
  await picture("desk");
  await payByCard.click();

  await test.step("the gateway is another page, and one can come back without paying", async () => {
    await expect(guest.getByRole("heading", { name: TITLE })).toBeVisible();
    await guest.getByRole("link", { name: "Go back without paying" }).click();
    await expect(guest.getByText("Chỗ được giữ cho bạn đến", { exact: false })).toBeVisible();
    await picture("waiting");
    await guest.getByRole("link", { name: "Tới trang trả tiền" }).click();
  });

  await test.step("a declined card may be followed by a good one", async () => {
    await guest.getByRole("button", { name: "Pay with a card that is declined" }).click();
    await expect(guest.getByText("The card was declined.")).toBeVisible();
    await guest.getByRole("button", { name: "Pay", exact: true }).click();
    await expect(guest.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();
  });

  await test.step("a cancelled evening pays the card back", async () => {
    const slip = slipOf(office, showId);
    await slip.getByRole("button", { name: "Hủy đêm diễn" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    await expect(async () => {
      await guest.reload();
      await expect(guest.getByText("Tiền vé đang về lại thẻ", { exact: false })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await picture("refunded");
  });
});
