// Bench helper: creates a playlist of N random library tracks in the database at XCMP_DB and prints its id.
// The track ids are read from the database first (read-only), before the app opens it.
//   XCMP_DB=<library.db> node scripts/make-playlist.mjs [n=5000] [name]
import { launch } from "./webview-cdp.mjs";
import { execFileSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const n = Number(process.argv[2] ?? 5000);
const name = process.argv[3] ?? `Bench ${n}`;
const db = process.env.XCMP_DB;
if (!db) throw new Error("set XCMP_DB");
const ids = JSON.parse(execFileSync("python", ["-c", "import sqlite3,sys,json,random; c=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True); ids=[r[0] for r in c.execute('select id from tracks')]; random.seed(5000); print(json.dumps(random.sample(ids,min(len(ids),int(sys.argv[2])))))", db, String(n)]).toString());
const app = await launch({ exe: resolve(root, "src-tauri/target/release/xcmp.exe"), env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: resolve(dirname(db), `wv2mk-${Date.now()}`) } });
try {
  await app.until("!!window.__TAURI_INTERNALS__");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  const id = await app.evaluate(`(async () => {
    const inv = window.__TAURI_INTERNALS__.invoke;
    const have = (await inv("playlists_list")).find((p) => p.name === ${JSON.stringify(name)});
    if (have) return have.id;
    return inv("playlist_create", { name: ${JSON.stringify(name)}, ids: ${JSON.stringify(ids)} });
  })()`);
  console.log(JSON.stringify({ playlistId: id }));
} finally {
  await app.close();
}
