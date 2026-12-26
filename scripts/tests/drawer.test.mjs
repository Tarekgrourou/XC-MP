// Unit tests for the open album drawer kept with its page (src/shell/drawer.ts). Run: node --test scripts/tests/drawer.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawerIn, drawerKey, drawerOf, setDrawer, sizeDrawer } from "../../src/shell/drawer.ts";

test("one memory per page: albums, each artist, genre and decade", () => {
  const keys = [{ page: "albums" }, { page: "home" }, { page: "artist", artistId: 3 }, { page: "artist", artistId: 4 }, { page: "genre", genre: 3 }, { page: "genre" }, { page: "decade", decade: 1990 }, { page: "decade" }].map((e) => drawerKey(e));
  assert.equal(new Set(keys).size, keys.length);
  // a new visit to the same page (sidebar, pin) finds the same drawer
  assert.equal(drawerKey({ page: "artist", artistId: 3, scrollTop: 900 }), drawerKey({ page: "artist", artistId: 3 }));
});

test("two shelves of a page keep their own drawer", () => {
  assert.notEqual(drawerKey({ page: "home" }, "added"), drawerKey({ page: "home" }, "rediscover"));
});

test("open, replace, close", () => {
  setDrawer("k", 7);
  assert.equal(drawerOf("k").id, 7);
  setDrawer("k", 8);
  assert.equal(drawerOf("k").id, 8);
  setDrawer("k", null);
  assert.equal(drawerOf("k"), undefined);
});

test("the measured height stays with its album only", () => {
  setDrawer("h", 1);
  sizeDrawer("h", 1, 300);
  assert.equal(drawerOf("h").height, 300);
  sizeDrawer("h", 2, 999); // a late measure of a drawer that was replaced
  assert.equal(drawerOf("h").height, 300);
  setDrawer("h", 2);
  assert.equal(drawerOf("h").height, undefined);
  setDrawer("h", 2); // the same album again keeps what is known
  sizeDrawer("h", 2, 120);
  setDrawer("h", 2);
  assert.equal(drawerOf("h").height, 120);
});

test("an album that left the list closes its drawer; one that moved keeps it", () => {
  setDrawer("g", 5);
  assert.equal(drawerIn("g", [9, 5, 1]), 1);
  assert.equal(drawerIn("g", [5, 9]), 0);
  assert.equal(drawerIn("g", [9, 1]), -1);
  assert.equal(drawerOf("g"), undefined);
  assert.equal(drawerIn("none", [1]), -1);
});
