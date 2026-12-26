// Unit tests for replies out of order (src/library/latest.ts). Run: node --test scripts/tests/latest.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { latest } from "../../src/library/latest.ts";

const later = () => {
  let done, fail;
  const p = new Promise((a, b) => ((done = a), (fail = b)));
  return { p, done, fail };
};

test("a late reply to an older request is not used", async () => {
  const run = latest();
  const seen = [];
  const [a, b] = [later(), later()];
  const both = [run(a.p, (v) => seen.push(v)), run(b.p, (v) => seen.push(v))];
  b.done("new");
  await both[1];
  a.done("old");
  await Promise.all(both);
  assert.deepEqual(seen, ["new"]);
});

test("in order, only the newest is used too", async () => {
  const run = latest();
  const seen = [];
  const [a, b] = [later(), later()];
  const both = [run(a.p, (v) => seen.push(v)), run(b.p, (v) => seen.push(v))];
  a.done("old");
  await both[0];
  assert.deepEqual(seen, []);
  b.done("new");
  await both[1];
  assert.deepEqual(seen, ["new"]);
});

test("an older failure is ignored, the newest one is reported", async () => {
  const run = latest();
  const seen = [];
  const [a, b] = [later(), later()];
  const both = [run(a.p, () => {}, () => seen.push("a")), run(b.p, () => {}, () => seen.push("b"))];
  a.fail(new Error("a"));
  b.fail(new Error("b"));
  await Promise.all(both);
  assert.deepEqual(seen, ["b"]);
  await assert.rejects(run(Promise.reject(new Error("c")), () => {}));
});
