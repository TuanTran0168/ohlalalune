import { expect, type Page, test } from "@playwright/test";

import { openEvening, PretendedBackend, SHOW_ID } from "./pretendedBackend";

const HOUR = 3_600_000;
const PRICE = 40;

/** Adds a ticket desk and an office to the pretended Director. */
class PretendedBoxOffice {
  points: number | null = null;
  hasGift = false;
  isSignedIn = false;
  role: "manager" | "usher" = "manager";
  isCancelled = false;
  remaining = 2;
  /** How many answers come from an instance that has not heard of the show yet. */
  staleAnswers = 0;
  readonly bodies: unknown[] = [];
  private order: { orderId: string; status: string } | null = null;
  private questions = 0;

  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    const backend = new PretendedBackend(this.page, {});
    await backend.open();
    await this.page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api/v1", "");
      const refuse = (status: number, code: string) => route.fulfill({ status, json: { code, message: "" } });
      const answer = this.answer(`${request.method()} ${path}`, request.postDataJSON());
      if (answer === undefined) return route.fallback();
      if (typeof answer === "string")
        return refuse(answer.startsWith("no_") ? 401 : answer.endsWith("_not_found") ? 404 : 403, answer);
      return route.fulfill(answer === null ? { status: 204 } : { json: answer });
    });
  }

  private orderBody() {
    return this.order && { ...this.order, showId: SHOW_ID, pricePoints: PRICE, isAdmitted: false };
  }

  /** An object is the answer, a string a refusal, null "done". */
  private answer(route: string, body: unknown): object | string | null | undefined {
    if (route === `GET /shows/${SHOW_ID}`) return (this.staleAnswers -= 1) >= 0 ? "show_not_found" : this.summary();
    if (route === "GET /shows") return { serverTimeMilliseconds: Date.now(), shows: [this.summary()] };
    if (route === "GET /wallet") {
      return this.points === null ? "no_session" : { points: this.points, hasWelcomeGift: this.hasGift };
    }
    if (route === "POST /guest-sessions") this.points ??= 0;
    if (route === "POST /wallet/welcome-gift") {
      this.points = (this.points ?? 0) + 30;
      this.hasGift = true;
      return null;
    }
    if (route === "POST /wallet/voucher-redemptions") {
      this.points = (this.points ?? 0) + 50;
      return { points: 50 };
    }
    if (route.endsWith("/stage")) return this.order?.status === "issued" ? undefined : "ticket_required";
    if (route === `GET /shows/${SHOW_ID}/ticket-sale`) {
      const order = this.orderBody();
      return { pricePoints: PRICE, capacity: 10, remaining: this.remaining, isOpen: true, ...(order && { order }) };
    }
    if (route.includes("/ticket-orders/")) return this.moveOrder(route);
    return this.answerStaff(route, body);
  }

  private moveOrder(route: string) {
    const [method, path] = route.split(" ");
    if (method === "PUT") {
      this.order = { orderId: path?.split("/").at(-1) ?? "", status: "awaiting_payment" };
      this.questions = 0;
    } else if (method === "DELETE" && this.order) {
      this.order.status = "refunding";
      this.questions = 0;
    } else if (this.order && (this.questions += 1) === 2) {
      const isPaying = this.order.status === "awaiting_payment";
      this.order.status = isPaying ? "issued" : "refunded";
      this.points = (this.points ?? 0) + (isPaying ? -PRICE : PRICE);
    }
    return this.orderBody() ?? "order_not_found";
  }

  private answerStaff(route: string, body: unknown): object | string | null | undefined {
    if (!route.includes("/staff/")) return undefined;
    if (route === "POST /staff/session") {
      if ((body as { password: string }).password !== "right") return "no_wrong_login";
      this.isSignedIn = true;
    }
    if (!this.isSignedIn) return "no_staff_session";
    const [method] = route.split(" ");
    if (method === "PUT" || (method === "POST" && !route.endsWith("/session"))) this.bodies.push(body);
    if (route.endsWith("/session")) {
      if (method === "DELETE") this.isSignedIn = false;
      const permissions =
        this.role === "usher"
          ? ["view_house"]
          : [
              "view_house",
              "schedule_shows",
              "sell_tickets",
              "cancel_shows",
              "create_vouchers",
              "switch_notices",
              "decorate_house",
            ];
      return method === "DELETE" ? null : { username: "lan", role: this.role, permissions };
    }
    if (route.endsWith("/cancellation")) this.isCancelled = true;
    if (route === "GET /staff/shows") return { serverTimeMilliseconds: Date.now(), shows: [this.houseShow()] };
    if (route === "POST /staff/shows") return { showId: "show-2" };
    if (route === "GET /staff/programmes") return { programmes: [PROGRAMME] };
    if (route === "GET /staff/vouchers") return { vouchers: [VOUCHER] };
    if (route === "GET /staff/actions") {
      return {
        actions: [
          {
            username: "lan",
            action: "ticket_sale_changed",
            subject: SHOW_ID,
            details: { pricePoints: PRICE, capacity: 10, isOpen: true },
            createdAtMilliseconds: Date.now(),
          },
        ],
      };
    }
    return null;
  }

  private summary() {
    return {
      showId: SHOW_ID,
      title: "Đêm nhung thử",
      mode: "once",
      sceneryKey: "velvet_room",
      accentColor: "#e8a96b",
      doorsOpenAtMilliseconds: Date.now() + HOUR / 2,
      startsAtMilliseconds: Date.now() + HOUR,
      durationMilliseconds: HOUR,
      songTitles: ["Khúc ballad khuya"],
      genreKeys: ["ballad"],
      ticketPricePoints: PRICE,
      ticketsRemaining: this.remaining,
    };
  }

  private houseShow() {
    return {
      ...this.summary(),
      status: this.isCancelled ? "cancelled" : "scheduled",
      isOver: this.isCancelled,
      canSellTickets: true,
      ticketSale: { pricePoints: PRICE, capacity: 10, isOpen: true, held: 8, awaiting: 1, issued: 7, admitted: 3, refunding: 0 },
    };
  }
}

const PROGRAMME = {
  programmeKey: "velvet-night",
  title: "Đêm nhung thử",
  sceneryKeys: ["velvet_room"],
  durationMilliseconds: 330_000,
  songTitles: ["Khúc ballad khuya"],
  canSellTickets: true,
};
const VOUCHER = { code: "ABCDE23456", points: 50, maximumUses: 10, used: 4, expiresAtMilliseconds: Date.now() + 24 * HOUR };

const hasNoSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("a stranger gets points, buys a ticket and returns it", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  await office.open();
  await page.goto("/");
  await expect(page.getByText("Còn 2 chỗ")).toBeVisible();
  await page.getByRole("link", { name: "Mua vé, 40 điểm" }).click();

  await page.getByLabel("Tên của bạn").fill("An");
  await page.getByRole("button", { name: "Nhận 100 điểm làm quen" }).click();
  // The pretended gift is too small, so a voucher is needed.
  await expect(page.getByText("Bạn còn thiếu 10 điểm", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mua vé" })).toBeDisabled();
  await page.getByLabel("Phiếu điểm").fill("abcde-23456");
  await page.getByRole("button", { name: "Dùng phiếu" }).click();
  expect(await hasNoSidewaysScroll(page)).toBe(true);

  await page.getByRole("button", { name: "Mua vé" }).click();
  await expect(page.getByRole("button", { name: "Đang in vé…" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();

  // An impatient double click only asks the question.
  await page.getByRole("button", { name: "Trả vé" }).dblclick();
  const confirm = page.getByRole("button", { name: "Bấm lần nữa để trả vé" });
  await expect(confirm).toBeVisible();
  await confirm.click({ delay: 600 });
  await expect(page.getByText("Điểm của vé đã về lại ví bạn.")).toBeVisible();
  await expect(page.getByText("80 điểm")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mua vé" })).toBeEnabled();
});

test("a full house sells nothing", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  Object.assign(office, { points: 100, hasGift: true, remaining: 0 });
  await office.open();
  await page.goto(`/shows/${SHOW_ID}`);
  await expect(page.getByRole("button", { name: "Hết chỗ" })).toBeDisabled();
});

test("a show that was announced a moment ago is found", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  Object.assign(office, { points: 100, hasGift: true, staleAnswers: 2 });
  await office.open();
  await page.goto(`/shows/${SHOW_ID}`);
  await expect(page.getByRole("button", { name: "Mua vé" })).toBeEnabled();
  await expect(page.getByText("Đêm diễn này không còn mở.")).toHaveCount(0);
});

test("a free show has no desk", async ({ page }) => {
  await openEvening(page);
  await expect(page.getByRole("button", { name: "Xé vé vào cửa" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Trả vé" })).toHaveCount(0);
});

test("the manager runs the house", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  await office.open();
  await page.goto("/admin");
  await page.getByLabel("Tên đăng nhập").fill("lan");
  await page.getByLabel("Mật khẩu").fill("wrong");
  await page.getByRole("button", { name: "Vào phòng quản lý" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible();
  await page.getByLabel("Mật khẩu").fill("right");
  await page.getByRole("button", { name: "Vào phòng quản lý" }).click();

  const slip = page.getByRole("article", { name: "Đêm nhung thử" });
  await expect(slip.getByText("8 trên 10 chỗ")).toBeVisible();
  expect(await hasNoSidewaysScroll(page)).toBe(true);
  await slip.getByRole("button", { name: "Đổi giá, số chỗ" }).click();
  await slip.getByLabel("Số chỗ").fill("25");
  await slip.getByRole("button", { name: "Lưu" }).click();
  await expect.poll(() => office.bodies.at(-1)).toEqual({ pricePoints: PRICE, capacity: 25, isOpen: true });

  await page.getByLabel("Giờ mở màn").fill("2030-01-02T20:30");
  await page.getByRole("button", { name: "Lên lịch" }).click();
  await expect(page.getByText("Đã lên lịch.")).toBeVisible();
  expect(office.bodies.at(-1)).toEqual({
    programmeKey: "velvet-night",
    startsAtMilliseconds: Date.parse("2030-01-02T20:30:00+07:00"),
    ticketSale: { pricePoints: 50, capacity: 100, isOpen: true },
  });

  await slip.getByRole("button", { name: "Hủy đêm diễn" }).click();
  expect(office.isCancelled).toBe(false);
  await slip.getByRole("button", { name: /Bấm lần nữa: hủy và hoàn điểm 8 vé/ }).click({ delay: 600 });
  await expect.poll(() => office.isCancelled).toBe(true);

  await page.getByRole("tab", { name: "Phiếu điểm" }).click();
  await expect(page.getByText("ABCDE23456")).toBeVisible();
  await page.getByRole("button", { name: "Tạo phiếu" }).click();
  await expect.poll(() => office.bodies.at(-1)).toMatchObject({ points: 100, maximumUses: 20 });
  await page.getByRole("tab", { name: "Nhật ký" }).click();
  await expect(page.getByText("lan mở bán 10 vé, giá 40 điểm")).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByLabel("Mật khẩu")).toBeVisible();
});

test("an usher only looks", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  Object.assign(office, { isSignedIn: true, role: "usher" });
  await office.open();
  await page.goto("/admin");
  await expect(page.getByText("8 trên 10 chỗ")).toBeVisible();
  for (const name of ["Đổi giá, số chỗ", "Hủy đêm diễn", "Lên lịch"]) {
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  }
});

test("the switches of a notice are of one size on every screen, and off where the house cannot send", async ({ page }) => {
  const office = new PretendedBoxOffice(page);
  Object.assign(office, { isSignedIn: true });
  await office.open();
  const switches = ["site", "mail", "push"].map((channel) => ({ kind: "evening_reminder", channel, isOn: true }));
  await page.route("**/api/v1/staff/notice-switches", (route) =>
    route.fulfill({ json: { hasMailServer: true, isPushOn: false, switches } }),
  );
  await page.goto("/admin");
  await page.getByRole("tab", { name: "Thông báo" }).click();
  await expect(page.getByRole("switch")).toHaveCount(switches.length);
  for (const shown of await page.getByRole("switch").all()) {
    expect(await shown.boundingBox()).toMatchObject({ width: 44, height: 26 });
  }
  await expect(page.getByRole("switch", { name: /Trên máy/ })).toBeDisabled();
  await expect(page.getByRole("switch", { name: /Qua thư/ })).toBeEnabled();
  expect(await hasNoSidewaysScroll(page)).toBe(true);
  await page.screenshot({ path: `test-results/switches-${test.info().project.name}.png` });
});
