// Unit tests for the search's text rules (src/shell/search-text.ts). Run: node --test scripts/tests/search-text.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { addRecent, cleanRecent, fold, rankName } from "../../src/shell/search-text.ts";

test("names rank: start, word start, inside, none; without accents", () => {
  const rank = (n, q) => rankName(fold(n), fold(q));
  assert.deepEqual([rank("Café Blue", "cafe"), rank("My (Café)", "cafe"), rank("Decafé", "cafe"), rank("Tea", "cafe")], [0, 1, 2, -1]);
  assert.equal(rank("أغاني طَرب", "طرب"), 1);
});

test("nine searches leave the last eight, newest first", () => {
  let list = [];
  for (let i = 1; i <= 9; i++) list = addRecent(list, `s${i}`);
  assert.deepEqual(list, ["s9", "s8", "s7", "s6", "s5", "s4", "s3", "s2"]);
});

test("the same search again moves to the top, without case or accents", () => {
  assert.deepEqual(addRecent(["a", "Björk", "b"], " bjork "), ["bjork", "a", "b"]);
  assert.deepEqual(addRecent(["a"], "  "), ["a"]);
});

test("what was saved is made safe and keeps its order", () => {
  assert.deepEqual(cleanRecent(["a", 3, null, " ", "A", "b"]), ["a", "b"]);
  assert.deepEqual(cleanRecent("x"), []);
  assert.equal(cleanRecent(Array.from({ length: 20 }, (_, i) => `q${i}`)).join(), "q0,q1,q2,q3,q4,q5,q6,q7");
});
