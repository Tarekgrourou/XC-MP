// Unit tests for the drawn rows of Up next (src/shell/up-next.ts). Run: node --test scripts/tests/up-next.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawnRows, VIRTUAL_OVER } from "../../src/shell/up-next.ts";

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
