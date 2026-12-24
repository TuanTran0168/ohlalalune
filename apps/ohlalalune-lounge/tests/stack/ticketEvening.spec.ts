import { type Browser, expect, type Page, test } from "@playwright/test";

import { stageManager } from "./stageManager";

const TITLE = "Đêm nhung đỏ";
/** More than half of the welcome gift, so nobody can buy twice by accident. */
const PRICE = 60;
/** The doors are open by then, and the show does not start during the test. */
const STARTS_IN_MILLISECONDS = 10 * 60_000;
const TIME_ZONE = "Asia/Ho_Chi_Minh";

const localTime = (milliseconds: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" })
    .format(milliseconds)
    .replace(" ", "T");

async function openAs(browser: Browser, path: string, isPhone = false): Promise<Page> {
  const context = await browser.newContext(isPhone ? { viewport: { width: 390, height: 780 } } : {});
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

async function takeGift(page: Page, name: string): Promise<void> {
  await page.getByLabel("Tên của bạn").fill(name);
  await page.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
  await expect(page.getByText("100 điểm", { exact: true })).toBeVisible();
}

test("one ticket, two guests and a manager", async ({ browser }, info) => {
  const picture = (page: Page, name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.jpg`), type: "jpeg", quality: 75 });
  const username = `manager-${Date.now()}`;
  const password = /^password\s+(\S+)$/m.exec(stageManager("create-staff", "--username", username, "--role", "manager"))?.[1];
  if (!password) throw new Error("no account was created");

  const office = await openAs(browser, "/admin");
  await office.getByLabel("Tên đăng nhập").fill(username);
  await office.getByLabel("Mật khẩu").fill(password);
  await office.getByRole("button", { name: "Vào phòng quản lý" }).click();
  await office.getByLabel("Chương trình").selectOption({ label: TITLE });
  await office.getByLabel("Giờ mở màn").fill(localTime(Date.now() + STARTS_IN_MILLISECONDS));
  await office.getByLabel("Giá vé (điểm)").fill(String(PRICE));
  await office.getByLabel("Số chỗ").fill("1");
  const scheduled = office.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().endsWith("/staff/shows"),
  );
  await office.getByRole("button", { name: "Lên lịch" }).click();
  const { showId } = (await (await scheduled).json()) as { showId: string };
  const slip = office.locator("article", { has: office.locator(`a[href="/shows/${showId}"]`) });
  await expect(slip.getByText("0 trên 1 chỗ")).toBeVisible();

  const [an, binh] = await Promise.all([openAs(browser, `/shows/${showId}`), openAs(browser, `/shows/${showId}`, true)]);
  await Promise.all([takeGift(an, "An"), takeGift(binh, "Bình")]);
  await picture(an, "desk");

  await test.step("the last ticket is sold once", async () => {
    await an.getByRole("button", { name: "Mua vé" }).click();
    await expect(an.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();
    await picture(an, "ticket");
    await binh
      .getByRole("button", { name: /Mua vé|Hết chỗ/ })
      .click({ timeout: 2_000 })
      .catch(() => {});
    await expect(binh.getByRole("button", { name: "Hết chỗ" })).toBeVisible();
    await picture(binh, "sold-out");
  });

  await test.step("a returned ticket can be bought by somebody else", async () => {
    await an.getByRole("button", { name: "Trả vé" }).click();
    await an.getByRole("button", { name: "Bấm lần nữa để trả vé" }).click({ delay: 600 });
    await expect(an.getByText("Điểm của vé đã về lại ví bạn.")).toBeVisible();
    await expect(an.getByText("100 điểm", { exact: true })).toBeVisible();
    await expect(binh.getByRole("button", { name: "Mua vé" })).toBeEnabled({ timeout: 15_000 });
    await binh.getByRole("button", { name: "Mua vé" }).click();
    await binh.getByRole("button", { name: "Vào thẳng" }).click();
    await expect(binh.getByRole("button", { name: "Tắt tiếng" })).toBeVisible();
    await expect(slip.getByText("1 đã vào")).toBeVisible();
    await picture(office, "office");
  });

  await test.step("a cancelled evening gives the points back", async () => {
    await slip.getByRole("button", { name: "Hủy đêm diễn" }).click();
    await slip.getByRole("button", { name: /Bấm lần nữa/ }).click({ delay: 600 });
    await expect(binh.getByText("Đêm diễn đã được hủy", { exact: false })).toBeVisible();
    await binh.goto("/wallet");
    await expect(async () => {
      await binh.reload();
      await expect(binh.getByText("100 điểm", { exact: true })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await picture(binh, "wallet");
  });
});
