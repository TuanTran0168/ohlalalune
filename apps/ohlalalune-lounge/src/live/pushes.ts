import type { PushDevice } from "@/api/director";

const WORKER = "/service-worker.js";

/**
 * What this browser can do about notices when the lounge is closed.
 * `home_screen`: an iPhone, which wants the lounge on its home screen first.
 */
export type PushState = "impossible" | "home_screen" | "blocked" | "off" | "on";

/** Newer iPads say they are a Mac, but no Mac is touched. */
const isApplePhone = () =>
  /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const isPossible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscriptionHere(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(WORKER);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function readPushState(): Promise<PushState> {
  if (!isPossible()) return isApplePhone() ? "home_screen" : "impossible";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await subscriptionHere()) ? "on" : "off";
}

/** Must run inside a click: browsers only then ask the guest. Returns null when the guest says no. */
export async function subscribe(publicKey: string): Promise<PushDevice | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  await navigator.serviceWorker.register(WORKER);
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  if (old && !isFor(old, publicKey)) await old.unsubscribe();
  return describe(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
}

/** What this browser agreed to earlier. Null when the house has another key since then. */
export async function readSubscription(publicKey: string): Promise<PushDevice | null> {
  const held = await subscriptionHere();
  if (!held) return null;
  if (isFor(held, publicKey)) return describe(held);
  await held.unsubscribe();
  return null;
}

export async function unsubscribe(): Promise<string | null> {
  const held = await subscriptionHere();
  await held?.unsubscribe();
  return held?.endpoint ?? null;
}

function describe(subscription: PushSubscription): PushDevice {
  const { keys } = subscription.toJSON();
  return {
    endpoint: subscription.endpoint,
    publicKey: keys?.p256dh ?? "",
    secret: keys?.auth ?? "",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
}

function isFor(subscription: PushSubscription, publicKey: string): boolean {
  const key = subscription.options.applicationServerKey;
  return key !== null && encode(new Uint8Array(key)) === publicKey;
}

const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
