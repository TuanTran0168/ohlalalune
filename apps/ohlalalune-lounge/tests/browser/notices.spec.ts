import { expect, type Page, test } from "@playwright/test";

import type { Mailbox, Notice, ShowWish } from "@/api/director";

import { goIn, listed, openEvening, PretendedBackend } from "./pretendedBackend";

const HOUR = 3_600_000;
const FREE = listed("free", "Đêm mưa trên mái", { doorsOpenAtMilliseconds: Date.now() + 5 * HOUR });
const SOLD_OUT = listed("sold-out", "Đêm nhung đỏ", { ticketPricePoints: 30, ticketsRemaining: 0 });
const ON_SALE = listed("on-sale", "Đêm bến trăng", { ticketPricePoints: 30, ticketsRemaining: 4 });

const notice = (noticeId: string, details: Partial<Notice> = {}): Notice => ({
  noticeId,
  kind: "evening_reminder",
  showId: "free",
  showTitle: FREE.title,
  startsAtMilliseconds: Date.now() + 2 * HOUR,
  createdAtMilliseconds: Date.now(),
  isSeen: false,
  ...details,
});

/** Adds notices, wishes and a mailbox to the pretended Director. */
class PretendedNotices {
  readonly wishes = new Map<string, ShowWish>();
  readonly requests: string[] = [];
  mailbox: Mailbox = { isOffered: true, isConfirmed: false };
  cancelledWith: string | null = null;

  constructor(readonly notices: Notice[] = []) {}

  async open(page: Page): Promise<void> {
    await page.route("**/api/v1/**", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      this.requests.push(request.url());
      const answer = this.answer(`${request.method()} ${url.pathname.replace("/api/v1", "")}`, request.postDataJSON());
      if (answer === undefined) return route.fallback();
      if (typeof answer === "string") return route.fulfill({ status: 409, json: { code: answer, message: "" } });
      return route.fulfill(answer === null ? { status: 204 } : { json: answer });
    });
  }

  private answer(route: string, body: Record<string, string>): object | string | null | undefined {
    const wished = /^(PUT|DELETE) \/shows\/(.+)\/wish$/.exec(route);
    if (wished?.[2]) {
      if (wished[1] === "PUT") this.wishes.set(wished[2], body.wish as ShowWish);
      else this.wishes.delete(wished[2]);
      return null;
    }
    switch (route) {
      case "GET /notices":
        return { notices: this.notices };
      case "POST /notices/seen":
        return null;
      case "GET /show-wishes":
        return { wishes: [...this.wishes].map(([showId, wish]) => ({ showId, wish })) };
      case "GET /mailbox":
        return this.mailbox;
      case "PUT /mailbox":
        this.mailbox = { isOffered: true, isConfirmed: false, address: body.address };
        return null;
      case "DELETE /mailbox":
        this.mailbox = { isOffered: true, isConfirmed: false };
        return null;
      case "POST /mailbox/confirmation":
        if (body.code !== "012345") return "wrong_code";
        this.mailbox = { ...this.mailbox, isConfirmed: true };
        return null;
      case "POST /mailbox/cancellation":
        this.cancelledWith = body.code ?? null;
        return null;
      default:
        return undefined;
    }
  }
}

async function expectComfortable(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const control of await page.locator("main :is(button, .button, input)").all()) {
    expect((await control.boundingBox())?.height, await control.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test("a guest asks for a reminder and for a place from the calendar", async ({ page }, info) => {
  await new PretendedBackend(page, { calendar: [[FREE, SOLD_OUT, ON_SALE]] }).open();
  const director = new PretendedNotices([notice("1"), notice("2", { isSeen: true })]);
  await director.open(page);
  await page.goto("/");
  const cardOf = (title: string) => page.getByRole("article").filter({ hasText: title });
  await cardOf(FREE.title).getByRole("button", { name: "Nhắc tôi" }).click();
  await expect(cardOf(FREE.title).getByRole("button", { name: "Đã hẹn nhắc" })).toHaveAttribute("aria-pressed", "true");
  await cardOf(SOLD_OUT.title).getByRole("button", { name: "Báo khi có chỗ" }).click();
  await expect(cardOf(SOLD_OUT.title).getByRole("button", { name: "Sẽ báo bạn" })).toBeVisible();
  // Whoever can buy a ticket has nothing to wait for.
  await expect(cardOf(ON_SALE.title).getByRole("button")).toHaveCount(0);
  expect([...director.wishes]).toEqual([
    ["free", "reminder"],
    ["sold-out", "place"],
  ]);
  await expectComfortable(page);
  await page.screenshot({ path: `test-results/notices-home-${info.project.name}.png`, fullPage: true });

  await expect(cardOf(FREE.title).getByRole("link", { name: "Chọn cách báo" })).toHaveAttribute("href", "/notices");
  await cardOf(FREE.title).getByRole("button", { name: "Đã hẹn nhắc" }).click();
  await expect(cardOf(FREE.title).getByRole("button", { name: "Nhắc tôi" })).toBeVisible();
  expect(director.wishes.has("free")).toBe(false);
  await page.getByRole("link", { name: "Thông báo, 1 tin mới" }).click();
  await expect(page).toHaveURL(/\/notices$/);
  await expect(page.locator(".news")).toHaveCount(0);
});

test("letters only go to an address whose code came back", async ({ page }, info) => {
  await new PretendedBackend(page, {}).open();
  const director = new PretendedNotices([
    notice("1"),
    notice("2", { kind: "place_free", showId: "sold-out", showTitle: SOLD_OUT.title }),
    notice("3", { kind: "evening_cancelled", isSeen: true }),
  ]);
  await director.open(page);
  await page.goto("/notices");
  await expect(page.locator(".notices > li")).toHaveCount(3);
  await expect(page.getByText("Mới", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Mua vé" })).toHaveAttribute("href", "/shows/sold-out");
  await expectComfortable(page);
  await page.screenshot({ path: `test-results/notices-${info.project.name}.png`, fullPage: true });

  await page.getByLabel("Địa chỉ email").fill("an@example.org");
  await page.getByRole("button", { name: "Gửi mã" }).click();
  await page.getByLabel("Mã xác nhận").fill("999999");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Mã chưa đúng" })).toBeVisible();
  await expectComfortable(page);
  await page.screenshot({ path: `test-results/notices-code-${info.project.name}.png`, fullPage: true });
  await page.getByLabel("Mã xác nhận").fill("012345");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Thư nhắc sẽ tới an@example.org.")).toBeVisible();
  await page.getByRole("button", { name: "Tắt thư và xóa địa chỉ" }).click();
  await expect(page.getByLabel("Địa chỉ email")).toBeVisible();
});

test("without a mail server nobody is asked for an address", async ({ page }) => {
  await new PretendedBackend(page, {}).open();
  const director = new PretendedNotices();
  director.mailbox = { isOffered: false, isConfirmed: false };
  await director.open(page);
  await page.goto("/notices");
  await expect(page.getByText(/^Chưa có tin nào/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nhận qua thư" })).toHaveCount(0);
});

test("the last line of a letter ends the letters and keeps its code out of every address", async ({ page }) => {
  await new PretendedBackend(page, {}).open();
  const director = new PretendedNotices();
  await director.open(page);
  const visited: string[] = [];
  page.on("request", (request) => visited.push(request.url()));
  await page.goto("/notices/off#the-code");
  await expectComfortable(page);
  await page.getByRole("button", { name: "Ngừng nhận thư" }).click();
  await expect(page.getByText(/^Xong rồi/)).toBeVisible();
  expect(director.cancelledWith).toBe("the-code");
  expect(visited.map((address) => address.split("#")[0]).filter((address) => address?.includes("the-code"))).toEqual([]);

  await page.goto("/notices/off");
  await page.reload();
  await page.getByRole("button", { name: "Ngừng nhận thư" }).click();
  await expect(page.getByText(/^Link này bị thiếu/)).toBeVisible();
});

test("somebody in the room hears of a place that is free again", async ({ page }) => {
  await page.clock.install();
  const director = new PretendedNotices([notice("old")]);
  await openEvening(page);
  await director.open(page);
  await goIn(page);
  await expect.poll(() => director.requests.some((address) => address.endsWith("/notices"))).toBe(true);
  director.notices.unshift(notice("new", { kind: "place_free", showId: "sold-out", showTitle: SOLD_OUT.title }));
  await page.clock.fastForward(61_000);
  await expect(page.getByText("“Đêm nhung đỏ” vừa có chỗ trống")).toBeVisible();
});
