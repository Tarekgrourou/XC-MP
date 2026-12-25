// H1: the selection, the focused row and the Shift anchor follow the track, not the row number.
import test from "node:test";
import assert from "node:assert/strict";
import { place, range, reconcile, start, stepFrom, targets } from "../../src/ui/tracklist/selection.ts";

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
