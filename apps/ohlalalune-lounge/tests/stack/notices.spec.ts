import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

import { lettersTo, readLetter } from "./mailbox";
import { openOffice, schedule, slipOf } from "./office";

const TITLE = "Đêm nhung đỏ";
const PRICE = 60;
const MINUTE = 60_000;
/** Reminders come two hours before, and the hour of a show is given in whole minutes. */
const REMIND_BEFORE = 120 * MINUTE;
/** The Director looks for news every half minute. */
const NEWS = { timeout: 45_000 };

async function subscribe(page: Page): Promise<string> {
  const address = `guest-${randomUUID().slice(0, 8)}@example.org`;
  await page.goto("/notices");
  await page.getByLabel("Địa chỉ email").fill(address);
  await page.getByRole("button", { name: "Gửi mã" }).click();
  await expect(page.getByLabel("Mã xác nhận")).toBeVisible();
  await expect.poll(() => lettersTo(address)).toHaveLength(1);
  const code = /\d{6}/.exec((await lettersTo(address))[0]?.Subject ?? "")?.[0] ?? "";
  await page.getByLabel("Mã xác nhận").fill(code);
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText(`Thư nhắc sẽ tới ${address}.`)).toBeVisible();
  return address;
}

const subjectsTo = async (address: string) => (await lettersTo(address)).map(({ Subject }) => Subject);

test("guests are told of an hour, a free place and a cancelled evening, and can end the letters", async ({ browser }) => {
  const office = await openOffice(browser);
  const [an, binh] = await Promise.all([browser.newPage(), browser.newPage()]);
  const [addressOfAn, addressOfBinh] = await Promise.all([subscribe(an), subscribe(binh)]);

  const soldOut = await schedule(office, {
    title: TITLE,
    startsAtMilliseconds: Date.now() + REMIND_BEFORE + 60 * MINUTE,
    tickets: { price: PRICE, capacity: 1 },
  });
  // The next whole minute after two hours from now: due within a minute.
  const free = await schedule(office, { title: TITLE, startsAtMilliseconds: Date.now() + REMIND_BEFORE + MINUTE });

  await test.step("who bought a ticket is not written to while that switch is off", async () => {
    await an.goto(`/shows/${free}`);
    await an.getByRole("button", { name: "Nhắc tôi" }).click();
    await expect(an.getByRole("button", { name: "Đã hẹn nhắc" })).toBeVisible();

    await an.goto(`/shows/${soldOut}`);
    await an.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
    await an.getByRole("button", { name: "Mua vé" }).click();
    await expect(an.getByRole("button", { name: "Trả vé" })).toBeVisible();
    await an.goto("/notices");
    await expect(an.getByText(`Bạn đã có vé “${TITLE}”`)).toBeVisible();
    expect(await subjectsTo(addressOfAn)).toHaveLength(1);
  });

  await test.step("the first in the queue hears of a free place", async () => {
    await binh.goto(`/shows/${soldOut}`);
    await binh.getByRole("button", { name: "Báo khi có chỗ" }).click();
    await expect(binh.getByRole("button", { name: "Sẽ báo bạn" })).toBeVisible();
    await an.goto(`/shows/${soldOut}`);
    await an.getByRole("button", { name: "Trả vé" }).click();
    await an.getByRole("button", { name: "Bấm lần nữa để trả vé" }).click({ delay: 600 });
    await expect.poll(() => subjectsTo(addressOfBinh), NEWS).toContain(`Có chỗ trống lại: ${TITLE}`);
  });

  await test.step("the reminder comes two hours before", async () => {
    await expect.poll(() => subjectsTo(addressOfAn), { timeout: 100_000 }).toContain(`Sắp mở màn: ${TITLE}`);
  });

  await test.step("the manager turns letters about tickets on, and off again", async () => {
    await office.getByRole("tab", { name: "Thông báo" }).click();
    const letters = office.getByRole("switch", { name: "Mua vé xong: Qua thư" });
    await expect(letters).not.toBeChecked();
    await letters.click();
    await expect(letters).toBeChecked();
    try {
      await binh.goto(`/shows/${soldOut}`);
      await binh.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
      await binh.getByRole("button", { name: "Mua vé" }).click();
      await expect(binh.getByRole("button", { name: "Trả vé" })).toBeVisible();
      await expect.poll(() => subjectsTo(addressOfBinh), NEWS).toContain(`Vé của bạn: ${TITLE}`);
    } finally {
      await letters.click();
      await expect(letters).not.toBeChecked();
    }
    await office.getByRole("tab", { name: "Đêm diễn" }).click();
  });

  await test.step("a cancelled evening is told, and the link in the letter ends them", async () => {
    const slip = slipOf(office, soldOut);
    await slip.getByRole("button", { name: "Hủy đêm diễn" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    const cancelled = `Đêm diễn bị hủy: ${TITLE}`;
    await expect.poll(() => subjectsTo(addressOfBinh), NEWS).toContain(cancelled);
    const letter = (await lettersTo(addressOfBinh)).find(({ Subject }) => Subject === cancelled);
    const link = /http\S+\/notices\/off#\S+/.exec(letter ? await readLetter(letter) : "")?.[0] ?? "";

    // In a browser that has never been here.
    const stranger = await (await browser.newContext()).newPage();
    await stranger.goto(link);
    await stranger.getByRole("button", { name: "Ngừng nhận thư" }).click();
    await expect(stranger.getByText(/^Xong rồi/)).toBeVisible();
    await binh.goto("/notices");
    await expect(binh.getByLabel("Địa chỉ email")).toBeVisible();
  });
});
