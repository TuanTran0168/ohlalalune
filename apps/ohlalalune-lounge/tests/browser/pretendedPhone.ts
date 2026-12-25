import type { Page } from "@playwright/test";

export interface PretendedDevice {
  endpoint: string;
  publicKey: string;
  secret: string;
}

/**
 * Chromium under test belongs to no push service. Everything else is real: the
 * permission, the service worker and what it shows.
 */
export async function pretendPushService(page: Page, device: PretendedDevice): Promise<void> {
  await page.context().grantPermissions(["notifications"]);
  await page.addInitScript(({ endpoint, publicKey, secret }) => {
    const KEPT = "test.subscribedWith";
    const bytesOf = (text: string) =>
      Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (byte) => byte.charCodeAt(0));
    const subscription = (key: string) => ({
      endpoint,
      options: { userVisibleOnly: true, applicationServerKey: bytesOf(key).buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: publicKey, auth: secret } }),
      unsubscribe: () => {
        localStorage.removeItem(KEPT);
        return Promise.resolve(true);
      },
    });
    PushManager.prototype.subscribe = function (options) {
      localStorage.setItem(KEPT, String(options?.applicationServerKey));
      return Promise.resolve(subscription(String(options?.applicationServerKey)) as unknown as PushSubscription);
    };
    PushManager.prototype.getSubscription = () => {
      const key = localStorage.getItem(KEPT);
      return Promise.resolve(key ? (subscription(key) as unknown as PushSubscription) : null);
    };
  }, device);
}
