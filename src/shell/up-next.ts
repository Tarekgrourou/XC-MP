// Which rows of a long queue are drawn (cleanup phase 3, M10), and what is left of the list that plays (1.4 CR-37).
// Without React so it can be tested.
import type { TrackRow } from "../library/types";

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

interface Rest {
  contextName: string | null;
  /** the first tracks left, at most 100 */
  contextUpcoming: Pick<TrackRow, "album" | "albumId" | "disc" | "durationSec">[];
  contextRemaining: number;
  shuffle: boolean;
}

/** What the queue says about the tracks left in the list that plays (1.4 CR-37). */
export function restOf(q: Rest) {
  const rows = q.contextUpcoming;
  const first = rows[0];
  // an album that was started as an album; one that happens to end a playlist stays "From: {playlist}"
  const album = !!first?.albumId && first.album === q.contextName && rows.every((r) => r.albumId === first.albumId);
  const sec = rows.reduce((s, r) => s + r.durationSec, 0);
  const discs = album && !q.shuffle && rows.some((r) => (r.disc ?? 1) > 1);
  return {
    album,
    /** only when every track left is loaded */
    sec: rows.length === q.contextRemaining && sec > 0 ? sec : null,
    /** per row: the disc that starts there */
    discAt: rows.map((r, i) => (discs && (i === 0 || (rows[i - 1].disc ?? 1) !== (r.disc ?? 1)) ? (r.disc ?? 1) : null)),
  };
}
