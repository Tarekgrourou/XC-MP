// Which Up next rows are drawn (cleanup phase 3, M10), without React so it can be tested.

/** Longer lists draw only the rows in view (CLAUDE.md § Performance). */
export const VIRTUAL_OVER = 80;

/** Rows to draw: all of a short list; of a long one those in view (`first`–`last`) and always row `keep`, which has the
    keyboard focus, so Tab and the arrow keys go on from it after scrolling away. */
export function drawnRows(n: number, first: number, last: number, keep: number): number[] {
  const all = n <= VIRTUAL_OVER;
  const [from, to] = all ? [0, n - 1] : [Math.max(0, first), Math.min(n - 1, last)];
  const rows: number[] = [];
  for (let i = from; i <= to; i++) rows.push(i);
  if (keep >= 0 && keep < n && !rows.includes(keep)) {
    if (keep < from) rows.unshift(keep);
    else rows.push(keep);
  }
  return rows;
}
