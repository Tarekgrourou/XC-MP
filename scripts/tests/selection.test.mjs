// H1: the selection, the focused row and the Shift anchor follow the track, not the row number.
import test from "node:test";
import assert from "node:assert/strict";
import { follow, has, place, prune, range, reconcile, selectAll, selectMore, selectNone, selectOnly, selectedKeys, sizeOf, start, stepFrom, targetKeys, targets, toggle } from "../../src/ui/tracklist/selection.ts";

const ids = (s, i) => targets(s, i).map((k) => s.keys[k]);

test("a new sort keeps the same tracks selected", () => {
  let s = { ...start([10, 20, 30, 40, 50]), sel: new Set([10, 20, 30]), focus: 2, anchor: 0 };
  s = reconcile(s, [50, 40, 30, 20, 10]);
  assert.deepEqual([...s.sel].sort(), [10, 20, 30]);
  assert.deepEqual(ids(s, 2), [30, 20, 10]);
  assert.equal(s.keys[s.focus], 30);
  assert.equal(s.keys[s.anchor], 10);
  assert.deepEqual([...range(s, s.anchor, s.focus)], [30, 20, 10], "Shift extends from the same track");
});

test("a track that left the list is not selected, nor is the one in its place", () => {
  let s = { ...start([10, 20, 30]), sel: new Set([20]), focus: 1, anchor: 1 };
  s = reconcile(s, [10, 30]);
  assert.deepEqual([s.sel.size, s.focus, s.anchor], [0, -1, -1]);
  assert.equal(stepFrom(s, 1), 1, "↓ goes on where it was: 30");
  assert.equal(stepFrom(s, -1), 0, "↑: 10");
});

test("rows that arrive after the page opens keep the restored focus", () => {
  assert.equal(reconcile(start([], undefined, 3), [1, 2, 3, 4, 5]).focus, 3);
});

test("the same rows again change nothing", () => {
  const s = { ...start([1, 2]), sel: new Set([2]), focus: 1 };
  assert.deepEqual([...reconcile(s, [1, 2]).sel], [2]);
});

test("playlist: one of two copies of a track is selected; any change clears", () => {
  const all = [7, 8, 7, 9]; // track 7 twice; keys are the item positions
  let s = { ...start([0, 1, 2, 3], all), sel: new Set([2]), focus: 2, anchor: 2 };
  assert.deepEqual(targets(s, 2), [2]);
  assert.deepEqual([...reconcile(s, [0, 1, 2, 3], [...all]).sel], [2], "same content");
  assert.equal(reconcile(s, [3, 2, 1, 0], all).sel.size, 0, "sorted");
  s = reconcile(s, [0, 1, 2, 3], [8, 7, 9, 7]);
  assert.deepEqual([s.sel.size, s.focus, s.anchor], [0, -1, -1], "content");
});

test("playlist: a row the user moved stays selected, whichever arrives first", () => {
  const before = { ...start([0, 1, 2], [7, 8, 9]), sel: new Set([0]), focus: 0 };
  const after = [8, 7, 9];
  const a = reconcile(place(before, after, new Set([1]), 1), [0, 1, 2], after);
  const b = place(reconcile(before, [0, 1, 2], after), after, new Set([1]), 1);
  for (const s of [a, b]) assert.deepEqual([[...s.sel], s.focus], [[1], 1]);
  const other = reconcile(place(before, after, new Set([1]), 1), [0, 1, 2], [9, 8, 7]);
  assert.equal(other.sel.size, 0, "another change came instead");
});

// ---------- big lists (M16) ----------
/** 100,000 tracks, id = 10 × row, only the first 200 loaded; `asked` counts the requests for keys */
const big = () => {
  const rows = { count: 100_000, asked: 0, keyAt: (i) => (i < 200 ? i * 10 : undefined), keys: async (a, b) => (rows.asked++, Array.from({ length: Math.min(b, rows.count) - a }, (_, k) => (a + k) * 10)) };
  return rows;
};

test("big list: all but two, without holding the keys", async () => {
  const rows = big();
  let s = toggle(toggle(selectAll(start([])), 50), 70);
  assert.deepEqual([sizeOf(s, rows.count), has(s, 50), has(s, 60)], [99_998, false, true]);
  assert.equal(s.sel.size, 2);
  assert.equal(rows.asked, 0);
  s = toggle(s, 50);
  assert.equal(sizeOf(s, rows.count), 99_999, "an exception taken back");
  const ids = await selectedKeys(s, rows);
  assert.deepEqual([ids.length, ids[6], ids[7]], [99_999, 60, 80], "in list order");
  assert.equal(sizeOf(selectNone(s), rows.count), 0);
});

test("big list: Ctrl Shift adds a range, after all it is the range alone", () => {
  const s = selectOnly(start([]), [1, 2]);
  assert.deepEqual([...selectMore(s, [2, 3]).sel], [1, 2, 3]);
  const r = selectMore(selectAll(s), [2, 3]);
  assert.deepEqual([r.all, [...r.sel]], [false, [2, 3]]);
});

test("big list: an action is for the selection when its row is in it, else for the row, loaded or not", async () => {
  const rows = big();
  const s = selectOnly(start([]), [10, 20, 900_000]);
  assert.deepEqual(await targetKeys(s, rows, 1), [10, 20, 900_000]);
  assert.deepEqual(await targetKeys(s, rows, 90_000), [10, 20, 900_000], "far away, not loaded");
  assert.deepEqual(await targetKeys(s, rows, 5), [50]);
  const one = big();
  assert.deepEqual(await targetKeys(selectOnly(s, [50]), one, 5), [50]);
  assert.equal(one.asked, 0, "a loaded row alone asks nothing");
  assert.deepEqual(await targetKeys(s, rows, 100_001), [], "no such row");
});

test("big list: focus and anchor follow into the new view, unless the user moved on", () => {
  const s = { ...start([]), focus: 4, anchor: 2 };
  assert.deepEqual(follow(s, [4, 2], [40, 20]), { ...s, focus: 40, anchor: 20 });
  const gone = follow(s, [4, 2], [-1, 20]);
  assert.deepEqual([gone.focus, gone.lost, stepFrom(gone, 1)], [-1, 4, 4]);
  assert.equal(follow({ ...s, focus: 5 }, [4, 2], [40, 20]).focus, 5);
});

test("big list: tracks that left are let go, also as exceptions", () => {
  const s = selectOnly(start([]), [1, 2, 3]);
  assert.deepEqual([...prune(s, new Set([1, 3])).sel], [1, 3]);
  assert.equal(prune(s, new Set([1, 2, 3, 4])), s, "nothing gone: the same state");
  const all = prune(toggle(selectAll(s), 2), new Set([1, 3]));
  assert.equal(sizeOf(all, 2), 2);
});
