// Unit tests for the drawn rows of Up next (src/shell/up-next.ts). Run: node --test scripts/tests/up-next.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawnRows, restOf, VIRTUAL_OVER } from "../../src/shell/up-next.ts";

test("a short list draws every row, whatever is in view", () => {
  assert.deepEqual(drawnRows(3, 0, -1, 0), [0, 1, 2]);
  assert.equal(drawnRows(VIRTUAL_OVER, 0, 10, 0).length, VIRTUAL_OVER);
});

test("a long list draws what is in view and the focused row, in order", () => {
  assert.deepEqual(drawnRows(2000, 500, 503, 0), [0, 500, 501, 502, 503]);
  assert.deepEqual(drawnRows(2000, 500, 503, 1999), [500, 501, 502, 503, 1999]);
  assert.deepEqual(drawnRows(2000, 500, 503, 501), [500, 501, 502, 503]);
});

test("nothing outside the list, also just after it got shorter", () => {
  assert.deepEqual(drawnRows(100, 98, 140, 120), [98, 99]);
  assert.deepEqual(drawnRows(0, 0, -1, -1), []);
});

const row = (albumId, disc, durationSec = 60) => ({ album: `A${albumId}`, albumId, disc, durationSec });
const rest = (rows, more = {}) => restOf({ contextName: "A1", contextUpcoming: rows, contextRemaining: rows.length, shuffle: false, ...more });

test("the rest of an album started as an album", () => {
  const r = rest([row(1, 1), row(1, 2), row(1, 2)]);
  assert.deepEqual([r.album, r.sec, r.discAt], [true, 180, [1, 2, null]]);
});

test("disc headings: only for more than one disc, never shuffled", () => {
  assert.deepEqual(rest([row(1, 1), row(1)]).discAt, [null, null]);
  assert.deepEqual(rest([row(1, 2), row(1, 2)]).discAt, [2, null]);
  const r = rest([row(1, 2), row(1, 1)], { shuffle: true });
  assert.deepEqual([r.album, r.discAt], [true, [null, null]]);
});

test("a playlist stays a playlist, also when one album is left of it", () => {
  assert.equal(rest([row(1, 1), row(2, 1)]).album, false);
  const r = rest([row(1, 1), row(1, 2)], { contextName: "Mix" });
  assert.deepEqual([r.album, r.discAt], [false, [null, null]]);
});

test("no length while tracks are left out, or when none is known", () => {
  assert.equal(rest([row(1)], { contextRemaining: 2 }).sec, null);
  assert.equal(rest([row(1, 1, 0)]).sec, null);
});
