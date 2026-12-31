import { text } from "@/text/vi";

const PERCENT = 100;

/** The Director looks at the same number, so nobody has to wonder. */
export function EncoreMeter({ needed, share }: { needed: number; share: number }) {
  const reached = Math.min(1, share / needed);
  const words =
    share === 0 ? text.encore.invite : text.encore.progress(Math.round(share * PERCENT), Math.round(needed * PERCENT));
  return (
    <div className="encore">
      <p>{words}</p>
      <div
        role="meter"
        aria-label={text.encore.meter}
        aria-valuemin={0}
        aria-valuemax={PERCENT}
        aria-valuenow={Math.round(reached * PERCENT)}
        aria-valuetext={words}
      >
        <span style={{ scale: `${reached} 1` }} />
      </div>
    </div>
  );
}
