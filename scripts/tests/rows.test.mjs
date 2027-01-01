// Unit tests for the compact row format (src/library/rows.ts), on the same bytes the Rust encoder is tested with
// (library.rs, rows_encode_to_the_shared_bytes). Run: node --test scripts/tests/rows.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeRows, decodeWindow } from "../../src/library/rows.ts";

const hex = readFileSync(new URL("./fixtures/rows.hex", import.meta.url), "utf8").replace(/\s+/g, "");
const bytes = () => Uint8Array.from(hex.match(/../g), (h) => Number.parseInt(h, 16)).buffer;
const bare = (id, more = {}) => ({ id, title: `t${id}`, durationSec: 0, favorite: false, missing: false, unsupported: false, offline: false, plays: 0, addedAt: 0, size: 0, path: `p${id}`, ...more });

test("every field of a full row comes back", () => {
  assert.deepEqual(decodeRows(bytes())[0], {
    id: 7, title: "Été", artist: "Ann", album: "ألبوم", year: 1999, durationSec: 61.5, format: "FLAC 16/44.1",
    favorite: true, missing: false, unsupported: false, offline: false, genre: "Jazz", bitrate: 900, sampleRate: 44100,
    plays: 3, addedAt: 1_700_000_000_000, lastPlayed: 1_700_000_100_000, size: 1234, path: "C:/m/1.flac",
    albumId: 5, artistId: 6, rating: 4, disc: 2, trackNo: 11,
  });
});

test("neither number, a disc only, and a disc number that does not fit", () => {
  assert.deepEqual(decodeRows(bytes()).slice(1), [bare(8), bare(9, { disc: 1 }), bare(10, { trackNo: 65_535 })]);
});

test("a window keeps its rows after the new fields", () => {
  assert.deepEqual(decodeWindow(bytes()).map((r) => r?.id), [7, 8, 9, 10]);
});
