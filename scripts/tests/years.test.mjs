// Unit tests for the Decade page year jump mapping (src/pages/group/years.ts). Run: node --test scripts/tests/years.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { deciderIndex, jumpRow, yearAt } from "../../src/pages/group/years.ts";

// 6 across; 2010 has 7 albums (0–6), 2011 starts mid-row 1 (7), 2012 at 14 (row 2, col 2), 2013 at 24 (row 4 start)
const rail = [
  { label: "2010", index: 0 },
  { label: "2011", index: 7 },
  { label: "2012", index: 14 },
  { label: "2013", index: 24 },
];
const cols = 6;
const count = 30;
const atTop = (row) => yearAt(rail, deciderIndex(row, cols, count));

test("every year: the row a jump lands on reads as that year", () => {
  for (const r of rail) assert.equal(atTop(jumpRow(rail, r.label, cols)), r.label, r.label);
});

test("a year starting exactly at a row start is not read as the year before", () => {
  assert.equal(jumpRow(rail, "2013", cols), 4);
  assert.equal(atTop(4), "2013");
  assert.equal(atTop(3), "2012"); // the row above (the old off-by-one) belongs to 2012
});

test("mixed rows read as the year of their last album", () => {
  assert.equal(atTop(0), "2010"); // 0–5
  assert.equal(atTop(1), "2011"); // 6 (2010) … 11 (2011)
  assert.equal(atTop(2), "2012"); // 12–13 (2011), 14–17 (2012)
});

test("edges: the last row is clamped to the last album; before the first year is null; no albums", () => {
  assert.equal(deciderIndex(4, cols, count), 29);
  assert.equal(deciderIndex(9, cols, count), 29);
  assert.equal(yearAt(rail, -1), null);
  assert.equal(yearAt([], 5), null);
  assert.equal(deciderIndex(0, cols, 0), 0);
  assert.equal(jumpRow(rail, "2019", cols), undefined);
});

test("descending years: indexes still ascend along the rail", () => {
  const desc = [
    { label: "2019", index: 0 },
    { label: "2018", index: 3 },
    { label: "2015", index: 12 },
  ];
  assert.equal(yearAt(desc, deciderIndex(jumpRow(desc, "2018", 6), 6, 20)), "2018");
  assert.equal(yearAt(desc, deciderIndex(jumpRow(desc, "2015", 6), 6, 20)), "2015");
});
