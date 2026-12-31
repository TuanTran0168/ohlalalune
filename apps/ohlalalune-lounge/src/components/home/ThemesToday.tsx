import type { PartOfToday } from "@/api/director";
import { formatTime } from "@/text/format";
import { text } from "@/text/vi";

/** What a room is playing at this hour, and what comes after it. */
export function ThemesToday({ parts = [] }: { parts?: PartOfToday[] }) {
  const [now, next] = parts;
  if (!now) return null;
  return (
    <p className="themesToday">
      <strong>{now.theme}</strong>
      {next && <span>{text.home.comes(formatTime(next.startsAtMilliseconds), next.theme)}</span>}
    </p>
  );
}
