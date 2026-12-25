import { expect, type Page, test } from "@playwright/test";

import type { PushDevice } from "../../src/api/director";
import { PretendedBackend } from "./pretendedBackend";
import { pretendPushService } from "./pretendedPhone";

const HOUSE_KEY = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const NEW_HOUSE_KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const PHONE = { endpoint: "https://push.example.org/this-phone", publicKey: "the-key", secret: "the-secret" };

/** The small headless browser refuses every notice; the whole one shows them. */
test.use({ channel: "chromium" });

/** Adds the push side to the pretended Director. */
class PretendedPushes {
  devices: PushDevice[] = [];
  isServiceDown = false;
  publicKey: string | undefined = HOUSE_KEY;

  async open(page: Page): Promise<void> {
    await page.route("**/api/v1/notices", (route) => route.fulfill({ json: { notices: [] } }));
    await page.route("**/api/v1/push**", (route) => route.fulfill({ json: { publicKey: this.publicKey } }));
    await page.route("**/api/v1/push/device", (route) => {
      if (this.isServiceDown) return route.fulfill({ status: 503, json: { code: "push_unavailable", message: "" } });
      this.devices.push(route.request().postDataJSON() as PushDevice);
      return route.fulfill({ status: 204 });
    });
    await page.route("**/api/v1/push/device/removal", (route) => {
      const { endpoint } = route.request().postDataJSON() as PushDevice;
      this.devices = this.devices.filter((device) => device.endpoint !== endpoint);
      return route.fulfill({ status: 204 });
    });
  }
}

async function openNotices(page: Page): Promise<PretendedPushes> {
  await new PretendedBackend(page, {}).open();
  const pushes = new PretendedPushes();
  await pushes.open(page);
  return pushes;
}

const turnOn = (page: Page) => page.getByRole("button", { name: "Bật trên máy này" });
const turnOff = (page: Page) => page.getByRole("button", { name: "Tắt trên máy này" });

test("one press turns notices on for this phone, and another one off", async ({ page }, info) => {
  await pretendPushService(page, PHONE);
  const pushes = await openNotices(page);
  await page.goto("/notices");
  await expect(turnOn(page)).toBeVisible();
  expect((await turnOn(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/pushes-${info.project.name}.png`, fullPage: true });
  await turnOn(page).click();
  await expect(page.getByText("Máy này sẽ báo khi có tin.")).toBeVisible();
  expect(pushes.devices).toEqual([{ ...PHONE, timeZone: expect.any(String) }]);

  // The house hears of it again on every visit, in case it forgot.
  pushes.devices = [];
  await page.reload();
  await expect(turnOff(page)).toBeVisible();
  expect(pushes.devices).toHaveLength(1);
  await turnOff(page).click();
  await expect(turnOn(page)).toBeVisible();
  expect(pushes.devices).toEqual([]);
});

test("notices are not called on when they could not be sent, or when the house has a new key", async ({ page }) => {
  await pretendPushService(page, PHONE);
  const pushes = await openNotices(page);
  pushes.isServiceDown = true;
  await page.goto("/notices");
  await turnOn(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Chưa gửi thử được" })).toBeVisible();
  await expect(turnOn(page)).toBeVisible();

  pushes.isServiceDown = false;
  await turnOn(page).click();
  await expect(turnOff(page)).toBeVisible();
  pushes.publicKey = NEW_HOUSE_KEY;
  await page.reload();
  await expect(turnOn(page)).toBeVisible();
});

test("a house without a key, and a browser that says no", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "denied" }));
  const pushes = await openNotices(page);
  await page.goto("/notices");
  await expect(page.getByText(/^Trình duyệt đang chặn/)).toBeVisible();
  pushes.publicKey = undefined;
  await page.reload();
  await expect(page.getByText(/^Chưa có tin nào/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Báo trên máy này" })).toHaveCount(0);
});

test("an iPhone is told to put the lounge on its home screen first", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  await page.addInitScript(() => Reflect.deleteProperty(window, "PushManager"));
  await openNotices(page);
  await page.goto("/notices");
  await expect(page.getByText("Chọn “Thêm vào MH chính”.")).toBeVisible();
  await page.screenshot({ path: "test-results/pushes-iphone.png", fullPage: true });
  await context.close();
});

test("the lounge can stand on a home screen", async ({ page, request }) => {
  await openNotices(page);
  await page.goto("/notices");
  const address = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = (await (await request.get(address ?? "")).json()) as { display: string; icons: { src: string }[] };
  expect(manifest.display).toBe("standalone");
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  for (const picture of [...manifest.icons.map(({ src }) => src), apple ?? "", "/icons/badge-96.png"]) {
    expect((await request.get(picture)).headers()["content-type"], picture).toBe("image/png");
  }
});

test("a phone that is woken shows the notice, also when it cannot read it", async ({ page, context }) => {
  await context.grantPermissions(["notifications"]);
  await openNotices(page);
  await page.goto("/notices");
  const devTools = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    devTools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    });
  });
  await devTools.send("ServiceWorker.enable");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/service-worker.js");
    await navigator.serviceWorker.ready;
  });
  const registrationId = await registered;
  const wakeWith = (data: string) =>
    devTools.send("ServiceWorker.deliverPushMessage", { origin: new URL(page.url()).origin, registrationId, data });
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map(({ body, data, title }) => ({
        title,
        body,
        path: (data as { path: string }).path,
      }));
    });

  const news = { title: "Sắp mở màn: Đêm nhung đỏ", body: "Tìm sẵn tai nghe nhé.", path: "/shows/velvet", tag: "1" };
  await wakeWith(JSON.stringify(news));
  await wakeWith(JSON.stringify(news));
  await expect.poll(shown).toEqual([{ title: news.title, body: news.body, path: news.path }]);
  // The developer tools sometimes drop what they deliver, so this one may be sent again.
  await expect(async () => {
    await wakeWith("not what the house writes");
    await expect.poll(shown, { timeout: 1_000 }).toContainEqual({ title: "Ohlalalune", body: "", path: "/notices" });
  }).toPass();
});
