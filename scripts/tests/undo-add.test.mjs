// Unit tests for Undo after "Add to playlist" (src/library/undo-add.ts). Run: node --test scripts/tests/undo-add.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { addedAt } from "../../src/library/undo-add.ts";

test("nothing changed since: the rows that were added", () => {
  assert.deepEqual(addedAt([1, 2, 7, 8], 2, [7, 8]), [2, 3]);
});

test("rows before them were removed or added: they are found where they are now", () => {
  assert.deepEqual(addedAt([2, 7, 8], 2, [7, 8]), [1, 2]);
  assert.deepEqual(addedAt([9, 1, 2, 7, 8], 2, [7, 8]), [3, 4]);
});

test("another track at that place is never taken out", () => {
  assert.deepEqual(addedAt([1, 2, 5], 2, [7]), []);
  assert.deepEqual(addedAt([1, 2], 2, [7]), []);
});

test("a track that was in the playlist before keeps its old place", () => {
  assert.deepEqual(addedAt([7, 1, 2, 7], 3, [7]), [3]);
  assert.deepEqual(addedAt([7, 1, 7], 3, [7]), [2]);
});

test("one of the added rows was removed: the others that are still at their place", () => {
  assert.deepEqual(addedAt([1, 2, 7, 9], 2, [7, 8, 9]), [2]);
});
