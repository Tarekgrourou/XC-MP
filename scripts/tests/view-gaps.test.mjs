// H7: rows that are gone since the view was made (id 0 from Rust) keep their place as a gap.
import test from "node:test";
import assert from "node:assert/strict";
import { decodeWindow } from "../../src/library/rows.ts";

/** Library::rows_bin with only the fields every row has (see decodeRows). */
function encode(ids) {
  const buf = new ArrayBuffer(4 + ids.length * 65);
  const v = new DataView(buf);
  v.setUint32(0, ids.length, true);
  // id 4 · ms 4 · year 2 · flags 1 · title 2 | bitrate … size 36 · genre? 1 · path 2 | album 4 · artist 4 · rating 1 · disc 2 · track number 2
  ids.forEach((id, i) => v.setUint32(4 + i * 65, id, true));
  return buf;
}

test("a removed track leaves a gap, the rows below keep their place", () => {
  assert.deepEqual(decodeWindow(encode([7, 0, 9])).map((r) => r?.id), [7, undefined, 9]);
});
