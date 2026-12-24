/** Small choices kept in this browser only. Storage may be switched off. */
const PREFIX = "ohlalalune.";

export function recall(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // The choice then lasts until the page is closed.
  }
}
