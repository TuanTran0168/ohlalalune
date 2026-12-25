/**
 * Runs without any page of the lounge, when a push service wakes the browser.
 * It only shows what the Director wrote and opens the page that belongs to it.
 * Nothing is kept for later: an evening cannot be heard offline.
 */
const NAME = "Ohlalalune";

/** Browsers take the permission away from a page that is woken and shows nothing. */
function read(data) {
  try {
    return data?.json() ?? {};
  } catch {
    return {};
  }
}

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  const { body, path = "/notices", tag, title = NAME } = read(event.data);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      data: { path },
      lang: "vi",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
    }),
  );
});

async function open(path) {
  const address = new URL(path, self.location.origin);
  if (address.origin !== self.location.origin) return;
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const shown = pages.find((page) => new URL(page.url).pathname === address.pathname);
  // Another page is left alone: somebody may be listening there.
  await (shown ? shown.focus() : self.clients.openWindow(address.href));
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data?.path ?? "/notices"));
});
