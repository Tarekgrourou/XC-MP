// H2, H3: an action on a selection gets every track of it, with its real rating and favorite state.
import test from "node:test";
import assert from "node:assert/strict";
import { allLoved, decodeStates, targetStates } from "../../src/library/track-state.ts";

const row = (id) => ({ id, rating: 0, favorite: false, missing: false, unsupported: false, offline: false });

test("1,000 tracks selected, 200 rows loaded: the action gets 1,000", async () => {
  const ids = Array.from({ length: 1000 }, (_, i) => i + 1);
  const rows = ids.map((id) => (id <= 200 ? row(id) : undefined));
  let asked = 0;
  const got = await targetStates(ids, rows, async (x) => (asked++, x.map((id) => ({ ...row(id), rating: 3 }))));
  assert.deepEqual(got.map((r) => r.id), ids);
  assert.equal(asked, 1);
  assert.equal(got[999].rating, 3);
});

test("loaded rows are used as they are", async () => {
  const rows = [row(1), row(2)];
  assert.deepEqual(await targetStates([1, 2], rows, () => assert.fail("asked")), rows);
});

test("one byte per track; a track that is gone is left out, one that is twice in a playlist stays twice", () => {
  const got = decodeStates([5, 6, 7, 5], new Uint8Array([128 | 4 | 8, 0, 128 | 16 | 32 | 64, 128 | 4 | 8]));
  const five = { id: 5, rating: 4, favorite: true, missing: false, unsupported: false, offline: false };
  assert.deepEqual(got, [five, { id: 7, rating: 0, favorite: false, missing: true, unsupported: true, offline: true }, five]);
});

test("H3: loved rows on screen, others below that are not: love all, not un-love all", async () => {
  const fav = (id, favorite) => ({ ...row(id), favorite });
  const loved = (r) => r.favorite;
  const seen = [fav(1, true), fav(2, true)];
  assert.equal(await allLoved(3, seen, loved, async () => [...seen, fav(3, false)]), false);
  assert.equal(await allLoved(3, seen, loved, async () => [...seen, fav(3, true)]), true);
  assert.equal(await allLoved(2, seen, loved, () => assert.fail("asked")), true, "all loaded");
  assert.equal(await allLoved(9, [fav(1, false)], loved, () => assert.fail("asked")), false, "one is enough");
  assert.equal(await allLoved(0, [], loved, () => assert.fail("asked")), false);
});
