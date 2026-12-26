// Unit tests for failed loads and failed actions (src/library/loads.ts). Run: node --test scripts/tests/loads.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BlockLoads, reporting } from "../../src/library/loads.ts";

const settled = () => new Promise((r) => setImmediate(r));
/** timers that run when the test says so */
const clock = () => {
  const due = [];
  return { wait: (f, ms) => due.push({ f, ms }), next: () => due.shift().f(), due };
};

test("a block is asked for once while it loads", async () => {
  const loads = new BlockLoads();
  let asked = 0;
  const got = [];
  const load = () => loads.load(3, async () => (asked++, "rows"), (r) => got.push(r));
  load();
  load();
  await settled();
  assert.equal(asked, 1);
  assert.deepEqual(got, ["rows"]);
});

test("a failed block is tried again by itself, and is not asked for twice meanwhile", async () => {
  const c = clock();
  const loads = new BlockLoads(c.wait);
  let asked = 0;
  const got = [];
  const load = () => loads.load(0, async () => { if (asked++ === 0) throw new Error("once"); return "rows"; }, (r) => got.push(r));
  load();
  await settled();
  load(); // the page rendered again
  assert.equal(asked, 1);
  c.next();
  await settled();
  assert.deepEqual(got, ["rows"]);
  assert.equal(c.due.length, 0);
});

test("after the last try the block is released: the next scroll asks again", async () => {
  const c = clock();
  const errors = [];
  const loads = new BlockLoads(c.wait, (e) => errors.push(e.message));
  let asked = 0;
  const load = () => loads.load(0, async () => { asked++; throw new Error("down"); }, () => assert.fail());
  load();
  await settled();
  while (c.due.length) c.next(), await settled();
  const tries = asked;
  assert.ok(tries > 1 && tries < 10);
  assert.deepEqual(errors, ["down"]);
  load();
  await settled();
  assert.equal(asked, tries + 1);
});

test("a new list drops replies and retries of the old one", async () => {
  const c = clock();
  const loads = new BlockLoads(c.wait);
  const got = [];
  let done;
  loads.load(0, () => new Promise((r) => (done = r)), () => got.push("old"));
  loads.load(1, async () => { throw new Error("x"); }, () => got.push("old"));
  await settled();
  loads.clear();
  loads.load(0, async () => "n", () => got.push("new"));
  done("o");
  c.next();
  await settled();
  assert.deepEqual(got, ["new"]);
  let asked = 0;
  loads.load(1, async () => asked++, () => {});
  assert.equal(asked, 1);
});

test("a request that throws at once counts as failed", async () => {
  const c = clock();
  const loads = new BlockLoads(c.wait);
  loads.load(0, () => { throw new Error("x"); }, () => {});
  await settled();
  assert.equal(c.due.length, 1);
});

test("a failed action is reported, and what follows it does not run", async () => {
  let toasts = 0;
  const act = reporting(() => toasts++);
  assert.equal(await act(Promise.resolve(5)), 5);
  let after = false;
  await assert.rejects(act(Promise.reject(new Error("x"))).then(() => (after = true)), /x/);
  assert.equal(toasts, 1);
  assert.equal(after, false);
});
