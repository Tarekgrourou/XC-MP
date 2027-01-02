// Unit tests for an album's main button (src/pages/albums/album-play.ts). Run: node --test scripts/tests/album-play.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { albumPlay, shortTitle } from "../../src/pages/albums/album-play.ts";

const album = { id: 7, title: "Storm" };
const at = { at: 3, trackId: 30, nextTitle: "Sleep" };

test("in the player and started from this album: pause, or resume", () => {
  assert.equal(albumPlay(album, { state: "playing", albumId: 7, from: "Storm" }, at), "pause");
  assert.equal(albumPlay(album, { state: "paused", albumId: 7, from: "Storm" }, null), "resume");
});

test("a song of it inside a playlist, and another album with the same title, are not this album", () => {
  assert.equal(albumPlay(album, { state: "paused", albumId: 7, from: "My mix" }, null), "play");
  assert.equal(albumPlay(album, { state: "playing", albumId: 8, from: "Storm" }, at), "resumeAt");
});

test("stopped or nothing loaded: where it was left, else from the start", () => {
  assert.equal(albumPlay(album, { state: "stopped", albumId: 7, from: "Storm" }, at), "resumeAt");
  assert.equal(albumPlay(album, { state: "stopped" }, null), "play");
});

test("a long title is cut, whole characters only", () => {
  assert.equal(shortTitle("Like Antennas To Heaven…"), "Like Antennas To Heaven…");
  assert.equal(shortTitle("Nausicaä (Love Will Be Revealed)"), "Nausicaä (Love Will Be R…");
  assert.equal(shortTitle("🎵".repeat(30)), `${"🎵".repeat(24)}…`);
});
