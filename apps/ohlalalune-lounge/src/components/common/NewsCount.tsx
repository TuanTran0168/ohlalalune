/** More than this is simply many. */
const MOST_NEWS = 9;

/** How many new things wait behind an icon. Whoever cannot see it is told by the label of the button. */
export function NewsCount({ count }: { count: number }) {
  if (count === 0) return null;
  return <span className="news">{count > MOST_NEWS ? `${MOST_NEWS}+` : count}</span>;
}
