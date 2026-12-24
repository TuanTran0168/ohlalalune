import { type Browser, expect, type Page } from "@playwright/test";

import { hireManager } from "./localStack";

const TIME_ZONE = "Asia/Ho_Chi_Minh";

const localTime = (milliseconds: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" })
    .format(milliseconds)
    .replace(" ", "T");

/** Opens the office with a new manager's account. */
export async function openOffice(browser: Browser): Promise<Page> {
  const { password, username } = hireManager();
  const office = await (await browser.newContext()).newPage();
  await office.goto("/admin");
  await office.getByLabel("Tên đăng nhập").fill(username);
  await office.getByLabel("Mật khẩu").fill(password);
  await office.getByRole("button", { name: "Vào phòng quản lý" }).click();
  await expect(office.getByRole("tab", { name: "Đêm diễn" })).toBeVisible();
  return office;
}

export interface Plan {
  title: string;
  startsAtMilliseconds: number;
  tickets?: { price: number; capacity: number; priceVnd?: number };
}

/** Schedules an evening the way a manager does and returns its number. */
export async function schedule(office: Page, { startsAtMilliseconds, tickets, title }: Plan): Promise<string> {
  await office.getByLabel("Chương trình").selectOption({ label: title });
  await office.getByLabel("Giờ mở màn").fill(localTime(startsAtMilliseconds));
  if (tickets) {
    await office.getByLabel("Giá vé (điểm)").fill(String(tickets.price));
    await office.getByLabel("Số chỗ").fill(String(tickets.capacity));
    if (tickets.priceVnd) {
      await office.getByLabel("Nhận cả thẻ").check();
      await office.getByLabel("Giá vé bằng thẻ (đồng)").fill(String(tickets.priceVnd));
    }
  } else {
    await office.getByLabel("Bán vé đêm này").uncheck();
  }
  const scheduled = office.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().endsWith("/staff/shows"),
  );
  await office.getByRole("button", { name: "Lên lịch" }).click();
  return ((await (await scheduled).json()) as { showId: string }).showId;
}

export const slipOf = (office: Page, showId: string) =>
  office.locator("article", { has: office.locator(`a[href="/shows/${showId}"]`) });
