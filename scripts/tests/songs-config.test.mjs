// M16: the Songs columns, widths, order and sort saved by an earlier version load as they were.
// The real module, through Vite: its imports have no file endings, which Node alone does not resolve.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "vite";

// a store hook that reads once, so the view can be read without a page (set before anything imports React)
createRequire(import.meta.url)("react").useSyncExternalStore = (_, get) => get();
let server;
before(async () => {
  server = await createServer({ configFile: false, root: process.cwd(), logLevel: "error", server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, appType: "custom" });
});
after(() => server.close());

/** The view a start of the app makes of these saved prefs. */
async function load(allMusic) {
  globalThis.localStorage = { getItem: (k) => (k === "xcmp.prefs" ? JSON.stringify({ allMusic }) : null), setItem() {}, removeItem() {} };
  server.moduleGraph.invalidateAll();
  const { useAllMusicView } = await server.ssrLoadModule("/src/pages/all-music-view.ts");
  return useAllMusicView();
}
const MINE = { cols: ["size", "album", "artist", "path"], widths: { album: 200, artist: 150 }, sort: { key: "album", dir: -1 }, density: null };

test("a set saved by 1.3.0 loads unchanged", async () => {
  const v = await load({ active: "default", current: MINE, saved: [{ id: "u1", name: "Mine", cfg: { ...MINE, density: "compact" } }], v: 2 });
  assert.deepEqual(v.current, MINE);
  assert.deepEqual(v.saved, [{ id: "u1", name: "Mine", cfg: { ...MINE, density: "compact" } }]);
});

test("a set saved before 1.3 keeps its columns; the old default becomes the new one", async () => {
  assert.deepEqual((await load({ active: "default", current: MINE, saved: [] })).current, MINE);
  const old = await load({ active: "default", current: { ...MINE, cols: ["artist", "album", "year", "format"] }, saved: [] });
  assert.deepEqual(old.current, { ...MINE, cols: ["artist", "album", "format", "plays"] });
});

test("columns, widths and sorts it does not know are left out", async () => {
  const v = await load({ active: "gone", current: { cols: ["album", "mood", "album"], widths: { album: 99.6, mood: 50, year: -1 }, sort: { key: "mood", dir: 1 }, density: "huge" }, saved: [], v: 2 });
  assert.equal(v.active, "default");
  assert.deepEqual(v.current, { cols: ["album"], widths: { album: 100 }, sort: { key: "artist", dir: 1 }, density: null });
});
