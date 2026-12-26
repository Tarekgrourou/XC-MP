// 1.1 Stage B: Browse query times over IPC at 100k (release bench app, throwaway database).
//   node scripts/stage-b-ipc.mjs <db>     → docs/verification/1.1-b/ipc.json
// Each call: the first (cold, fills caches) call timed alone, 2 more warm-ups, then 20 timed rounds: p50 / p95 / max in ms (round trip, includes IPC + JSON).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { launch } from "../webview-cdp.mjs";

const root = resolve(import.meta.dirname, "../..");
const [dbPath] = process.argv.slice(2);
const app = await launch({
  exe: resolve(root, "src-tauri/target/release/xcmp.exe"),
  env: { XCMP_DB: dbPath, WEBVIEW2_USER_DATA_FOLDER: resolve(dbPath, "..", "wv2-ipc") },
});

const CALLS = {
  "summary": ["browse_summary", { quality: 0 }],
  "songs grouped · album artist · first block": ["browse_query", { sort: { key: "albumArtist", dir: 1 }, grouped: true, narrow: { quality: 0 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }],
  "songs grouped · year desc · first block": ["browse_query", { sort: { key: "year", dir: -1 }, grouped: true, narrow: { quality: 0 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }],
  "songs grouped · block at 50k": ["browse_query", { sort: { key: "albumArtist", dir: 1 }, grouped: true, narrow: { quality: 0 }, filter: "", hideUnavailable: false, blockStart: 50000, n: 200 }],
  "songs · Hi-Res chip": ["browse_query", { sort: { key: "albumArtist", dir: 1 }, grouped: true, narrow: { quality: 2 }, filter: "", hideUnavailable: false, blockStart: 0, n: 200 }],
  "songs · filter 'love'": ["browse_query", { sort: { key: "albumArtist", dir: 1 }, grouped: true, narrow: { quality: 0 }, filter: "love", hideUnavailable: false, blockStart: 0, n: 200 }],
  "artists · A–Z": ["browse_groups", { kind: "artists", quality: 0, sort: "name", dir: 1, filter: "" }],
  "artists · plays": ["browse_groups", { kind: "artists", quality: 0, sort: "plays", dir: -1, filter: "" }],
  "artists · Lossless chip": ["browse_groups", { kind: "artists", quality: 1, sort: "name", dir: 1, filter: "" }],
  "genres · tracks": ["browse_groups", { kind: "genres", quality: 0, sort: "tracks", dir: -1, filter: "" }],
  "decades": ["browse_groups", { kind: "decades", quality: 0, sort: "name", dir: -1, filter: "" }],
  "album heads · 40": ["album_heads", { ids: Array.from({ length: 40 }, (_, i) => i + 1) }],
};

try {
  await app.until("window.__TAURI_INTERNALS__ !== undefined");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await app.until("!/Scanning/.test(document.querySelector('.tb-health')?.innerText ?? '')", 600_000).catch(() => {});
  const out = {};
  for (const [name, [cmd, args]] of Object.entries(CALLS)) {
    out[name] = await app.evaluate(`(async () => {
      const inv = window.__TAURI_INTERNALS__.invoke;
      const args = ${JSON.stringify(args)};
      try {
        const c0 = performance.now(); await inv(${JSON.stringify(cmd)}, args); const cold = performance.now() - c0;
        for (let i = 0; i < 2; i++) await inv(${JSON.stringify(cmd)}, args);
        const t = [];
        for (let i = 0; i < 20; i++) { const s = performance.now(); await inv(${JSON.stringify(cmd)}, args); t.push(performance.now() - s); }
        t.sort((a, b) => a - b);
        const r = (v) => Math.round(v * 100) / 100;
        return { first: r(cold), p50: r(t[10]), p95: r(t[18]), max: r(t[19]) };
      } catch (e) { return { error: String(e) }; }
    })()`);
    console.log(name.padEnd(46), JSON.stringify(out[name]));
  }
  writeFileSync(resolve(root, "docs/verification/1.1-b/ipc.json"), JSON.stringify(out, null, 2));
} finally {
  app.close();
}
