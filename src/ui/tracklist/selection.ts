// Selection of a track list (H1). Pure, tested in scripts/tests/selection.test.mjs. Rows are named by a key, never by
// their number: the track id, or in a playlist (one track can be in it twice) the item's own position. When the rows
// change, the selection, the focused row and the Shift anchor stay with their tracks; one that is gone is let go.
// A playlist passes `content` (its track ids): positions mean other items once that changes, so all three are cleared.
export interface ListState {
  keys: readonly number[];
  content?: readonly number[];
  /** selected keys; with `all`, the keys that are not */
  sel: ReadonlySet<number>;
  /** big lists: everything in the list is selected, except `sel` */
  all?: boolean;
  /** row numbers in `keys`, -1 = none */
  focus: number;
  anchor: number;
  /** where the focused row was when it left the list: arrow keys go on from there */
  lost: number;
  /** what to select once the playlist has this content (the user's own move) */
  expect?: { content: readonly number[]; sel: ReadonlySet<number>; focus: number };
}

export const same = (a: readonly number[], b: readonly number[]) => a === b || (a.length === b.length && a.every((x, i) => x === b[i]));

export const start = (keys: readonly number[], content?: readonly number[], focus = -1): ListState => ({ keys, content, sel: new Set(), focus, anchor: -1, lost: -1 });

/** The state for the rows as they are now. The same object when nothing changed. */
export function reconcile(s: ListState, keys: readonly number[], content?: readonly number[]): ListState {
  if (same(s.keys, keys) && same(s.content ?? [], content ?? [])) return s;
  // the first rows: a focused row restored from history is waiting for them
  if (!s.keys.length && s.lost < 0) return { ...s, keys, content };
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
export const stepFrom = (s: Pick<ListState, "focus" | "lost">, by: number): number => (s.focus >= 0 || s.lost < 0 ? s.focus + by : by > 0 ? s.lost + by - 1 : s.lost + by);

// ---------- big lists (Songs: 100k tracks): the list never holds every key ----------
// `keys` stays empty. "All" is a flag with exceptions, a range or the whole selection is asked for when an action needs
// it, and the page says where the focused row and the anchor went when it opens another view (`follow`).

export interface BigRows {
  count: number;
  /** the key of a loaded row */
  keyAt: (i: number) => number | undefined;
  /** the keys of rows `from` to `to` (not included), loaded or not */
  keys: (from: number, to: number) => Promise<number[]>;
}

export const has = (s: Pick<ListState, "sel" | "all">, key: number): boolean => s.sel.has(key) !== !!s.all;
export const sizeOf = (s: Pick<ListState, "sel" | "all">, count: number): number => (s.all ? count - s.sel.size : s.sel.size);

export const selectNone = (s: ListState): ListState => (s.all || s.sel.size ? { ...s, all: false, sel: new Set() } : s);
export const selectAll = (s: ListState): ListState => ({ ...s, all: true, sel: new Set() });
export const selectOnly = (s: ListState, keys: Iterable<number>): ListState => ({ ...s, all: false, sel: new Set(keys) });

/** Ctrl click, Space: one row more or less; under "all" it becomes an exception, or stops being one. */
export function toggle(s: ListState, key: number): ListState {
  const sel = new Set(s.sel);
  if (!sel.delete(key)) sel.add(key);
  return { ...s, sel };
}

/** Ctrl Shift click: a range on top of what is selected (after "all": the range alone). */
export const selectMore = (s: ListState, keys: Iterable<number>): ListState => selectOnly(s, s.all ? keys : [...s.sel, ...keys]);

/** Selected (or excepted) tracks that are no longer in the list are let go. */
export function prune(s: ListState, there: ReadonlySet<number>): ListState {
  const sel = [...s.sel].filter((k) => there.has(k));
  return sel.length === s.sel.size ? s : { ...s, sel: new Set(sel) };
}

/** Another view of the list: rows `asked` (focus, anchor) of the old one are at `found` (-1 = gone). Nothing happens
 *  when the user moved on since they were asked for. */
export function follow(s: ListState, asked: readonly number[], found: readonly number[]): ListState {
  if (asked[0] !== s.focus || asked[1] !== s.anchor) return s;
  const [focus, anchor] = found;
  return { ...s, focus, anchor, lost: focus >= 0 ? -1 : s.focus >= 0 ? s.focus : s.lost };
}

/** Every selected key, in list order. */
export const selectedKeys = async (s: ListState, rows: BigRows): Promise<number[]> => (await rows.keys(0, rows.count)).filter((k) => has(s, k));

/** What an action on row `i` is for: the selection when `i` is in it, else `i`. The row need not be loaded. */
export async function targetKeys(s: ListState, rows: BigRows, i: number): Promise<number[]> {
  const key = rows.keyAt(i) ?? (await rows.keys(i, i + 1))[0];
  if (key === undefined) return [];
  return has(s, key) && sizeOf(s, rows.count) > 1 ? selectedKeys(s, rows) : [key];
}
