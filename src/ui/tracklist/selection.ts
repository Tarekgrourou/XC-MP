// Selection of a track list (H1). Pure, tested in scripts/tests/selection.test.mjs. Rows are named by a key, never by
// their number: the track id, or in a playlist (one track can be in it twice) the item's own position. When the rows
// change, the selection, the focused row and the Shift anchor stay with their tracks; one that is gone is let go.
// A playlist passes `content` (its track ids): positions mean other items once that changes, so all three are cleared.
export interface ListState {
  keys: readonly number[];
  content?: readonly number[];
  /** selected keys */
  sel: ReadonlySet<number>;
  /** row numbers in `keys`, -1 = none */
  focus: number;
  anchor: number;
  /** where the focused row was when it left the list: arrow keys go on from there */
  lost: number;
  /** what to select once the playlist has this content (the user's own move) */
  expect?: { content: readonly number[]; sel: ReadonlySet<number>; focus: number };
}

const same = (a: readonly number[], b: readonly number[]) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));

export const start = (keys: readonly number[], content?: readonly number[], focus = -1): ListState => ({ keys, content, sel: new Set(), focus, anchor: -1, lost: -1 });

/** The state for the rows as they are now. The same object when nothing changed. */
export function reconcile(s: ListState, keys: readonly number[], content?: readonly number[]): ListState {
  if (s.keys === keys && s.content === content) return s;
  // the first rows: a focused row restored from history is waiting for them
  if (!s.keys.length || (same(s.keys, keys) && same(s.content ?? [], content ?? []))) return { ...s, keys, content };
  if (content) {
    const e = s.expect;
    if (e && same(e.content, content)) return { keys, content, sel: e.sel, focus: e.focus, anchor: e.focus, lost: -1 };
    return { ...start(keys, content), lost: s.focus >= 0 ? s.focus : s.lost };
  }
  const there = new Set(keys);
  const at = (i: number) => (i < 0 ? -1 : keys.indexOf(s.keys[i]));
  const focus = at(s.focus);
  return { keys, sel: new Set([...s.sel].filter((k) => there.has(k))), focus, anchor: at(s.anchor), lost: focus >= 0 ? -1 : s.focus >= 0 ? s.focus : s.lost };
}

/** The rows an action on row `i` is for: the selection when `i` is in it, else `i`. In list order. */
export const targets = (s: ListState, i: number): number[] => (s.sel.has(s.keys[i]) ? s.keys.flatMap((k, n) => (s.sel.has(k) ? [n] : [])) : [i]);

/** The keys of rows `a` to `b`. */
export const range = (s: ListState, a: number, b: number): Set<number> => new Set(s.keys.slice(Math.min(a, b), Math.max(a, b) + 1));

/** After the user's own move: select `sel` in the playlist with `content`, now or when its rows arrive. */
export const place = (s: ListState, content: readonly number[], sel: ReadonlySet<number>, focus: number): ListState =>
  same(s.content ?? [], content) ? { ...s, sel, focus, anchor: focus, lost: -1, expect: undefined } : { ...s, expect: { content, sel, focus } };

/** The row `by` steps from the focused one, or from where it was before it left the list. */
export const stepFrom = (s: ListState, by: number): number => (s.focus >= 0 || s.lost < 0 ? s.focus + by : by > 0 ? s.lost + by - 1 : s.lost + by);
