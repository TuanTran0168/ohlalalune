const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com"]);
const SHORT_HOST = "youtu.be";
/** Addresses like /shorts/abc, where the video follows the first part. */
const PATHS = new Set(["shorts", "embed", "live"]);

/** Finds the video in whatever YouTube puts on the clipboard. */
export function readVideoId(text: string): string | null {
  const pasted = text.trim();
  if (VIDEO_ID.test(pasted)) return pasted;
  const address = pasted.includes("://") ? pasted : `https://${pasted}`;
  if (!URL.canParse(address)) return null;
  const link = new URL(address);
  const [first = "", second = ""] = link.pathname.split("/").filter(Boolean);
  let found: string | null = null;
  if (link.hostname === SHORT_HOST) found = first;
  else if (HOSTS.has(link.hostname)) found = PATHS.has(first) ? second : link.searchParams.get("v");
  return found && VIDEO_ID.test(found) ? found : null;
}
