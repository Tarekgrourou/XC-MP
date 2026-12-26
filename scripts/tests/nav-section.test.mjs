// Unit tests for the lit sidebar item (src/shell/nav-section.ts). Run: node --test scripts/tests/nav-section.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { navSection } from "../../src/shell/nav-section.ts";

test("the four sidebar pages light themselves", () => {
  for (const p of ["home", "browse", "albums", "favorites"]) assert.equal(navSection(p), p);
});

test("Home's list pages light Home, the Removed page lights Browse", () => {
  assert.equal(navSection("most-played"), "home");
  assert.equal(navSection("recently-added"), "home");
  assert.equal(navSection("removed"), "browse");
});

test("artist, genre and decade pages light Browse (T8a)", () => {
  for (const p of ["artist", "genre", "decade"]) assert.equal(navSection(p), "browse");
});

test("pages that belong to no item light nothing", () => {
  for (const p of ["album", "playlist", "smart", "playlists"]) assert.equal(navSection(p), null);
});
