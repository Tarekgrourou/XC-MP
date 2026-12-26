// Unit tests for the seek bar rules (src/library/seek.ts). Run: node --test scripts/tests/seek.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { SEEK_HOLD_MS, dragEnd, dragTo, settle, wheelNotches, wheelTarget } from "../../src/library/seek.ts";

test("a drag gives one place, on release", () => {
  let d = dragTo(null, 0.1, 7, true);
  for (const at of [0.2, 0.6, 0.5]) d = dragTo(d, at, 7, false);
  assert.equal(dragEnd(d, 7, 200_000), 100_000);
});

test("a track change drops the drag, and moving on does not bring it back", () => {
  const d = dragTo(null, 0.1, 7, true);
  assert.equal(dragEnd(d, 8, 200_000), null, "released on the next track");
  const moved = dragTo(d, 0.4, 8, false);
  assert.equal(moved, null);
  assert.equal(dragTo(moved, 0.5, 8, false), null);
  assert.equal(dragEnd(null, 8, 200_000), null, "cancelled");
  assert.equal(dragEnd(dragTo(null, 0.4, 8, true), 8, 0), null, "no length, no seek");
});

test("the thumb stays at the new place until the engine is there", () => {
  const p = { seq: 7, ms: 100_000, at: 0 };
  const report = (positionMs, now, playing = true, seq = 7) => settle(p, { seq, positionMs, playing }, now);
  assert.deepEqual(report(20_050, 30), { positionMs: 100_000, pending: p }, "a report from before the seek");
  assert.deepEqual(report(180_000, 30), { positionMs: 100_000, pending: p }, "also when seeking back");
  assert.deepEqual(report(100_000, 60), { positionMs: 100_000, pending: null });
  assert.deepEqual(report(100_090, 150), { positionMs: 100_090, pending: null });
  assert.deepEqual(report(100_000, 60, false), { positionMs: 100_000, pending: null }, "paused");
  assert.deepEqual(report(300, 60, true, 8), { positionMs: 300, pending: null }, "another track started");
  assert.deepEqual(report(20_050, SEEK_HOLD_MS + 1), { positionMs: 20_050, pending: null }, "never confirmed");
  assert.deepEqual(settle(null, { seq: 7, positionMs: 5, playing: true }, 0), { positionMs: 5, pending: null });
});

test("wheel: notches, touchpads, lines and Shift", () => {
  const e = (deltaY, more = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, shiftKey: false, ...more });
  assert.deepEqual(wheelNotches(0, e(-100)), { notches: 1, rest: 0 }, "up is forward");
  assert.deepEqual(wheelNotches(0, e(300)), { notches: -3, rest: 0 });
  assert.equal(wheelNotches(0, e(-3, { deltaMode: 1 })).notches, 1, "lines");
  assert.equal(wheelNotches(0, e(0, { deltaX: -100, shiftKey: true })).notches, 1);
  assert.equal(wheelNotches(0, e(0, { deltaX: -100 })).notches, 0, "a sideways swipe is not a seek");
  let rest = 0;
  let sum = 0;
  for (let i = 0; i < 25; i++) {
    const r = wheelNotches(rest, e(-10));
    rest = r.rest;
    sum += r.notches;
  }
  assert.equal(sum, 2, "small deltas add up");
});

test("wheel: 5 s a notch, 1 s with Shift, inside the track", () => {
  assert.equal(wheelTarget(60_000, 2, false, 200_000), 70_000);
  assert.equal(wheelTarget(60_000, -3, true, 200_000), 57_000);
  assert.equal(wheelTarget(3000, -1, false, 200_000), 0);
  assert.equal(wheelTarget(199_000, 1, false, 200_000), 200_000);
});
