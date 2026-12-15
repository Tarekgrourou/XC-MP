// Stage F gate screenshots → docs/verification/1.1-f. No playback. Run: node fgate.mjs <db> <tag> [empty]
// fgate DB (seeded test library): Home, Favorites Overview / Loved & rated / Habits at 1440 and 1100, light + dark, RTL.
// "empty" copy: favorites and ratings cleared → G6 07 empty; play history cleared → Home first run.
import { mkdirSync, writeFileSync } from "node:fs";
import { launch } from "file:///D:/Projects/XC-MP/scripts/webview-cdp.mjs";
// work folder: fbench/f.db (100k copy seeded with favorites, ratings, plays), fgate/, flook/
const S = process.env.XCMP_WORK ?? "C:/Users/Tarek/AppData/Local/Temp/claude/s/057928401667/scratchpad";
const out = "D:/Projects/XC-MP/docs/verification/1.1-f";
mkdirSync(out, { recursive: true });
const [db, tag, mode] = process.argv.slice(2);
const app = await launch({ exe: "D:/Projects/XC-MP/src-tauri/target/release/xcmp.exe", env: { XCMP_DB: db, WEBVIEW2_USER_DATA_FOLDER: `${S}/fgate/wv2g-${tag}` } });
const js = (f, ...a) => app.evaluate(`(${f})(...${JSON.stringify(a)})`);
const size = (w) => app.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
const shot = async (n) => {
  await app.sleep(1000);
  await app.screenshot(`${out}/${n}.png`);
};
const prefs = (p) => js((p) => window.__xcmpSetPrefs(p), p);
const go = async (page) => {
  await js((p) => window.__xcmpNavigate(p), page);
  await app.sleep(1500);
};
const tab = async (id) => {
  await js((id) => document.querySelector(`#fv-tab-${id}`)?.click(), id);
  await app.sleep(1500);
};
const res = { tag };
try {
  await app.until("typeof window.__xcmpSetPrefs === 'function'");
  await app.until("(document.querySelector('.tb-health')?.innerText ?? '').length > 0", 120_000);
  await size(1440);
  await prefs({ theme: "light", lang: "en", panelOpen: false, density: "balanced", accent: "blue" });
  await app.sleep(1500);
  if (mode === "empty") {
    await go("home");
    res.home = await js(() => document.querySelector(".workspace")?.innerText.slice(0, 400));
    await shot(`${tag}-home-first-run`);
    await go("favorites");
    res.fav = await js(() => document.querySelector(".fv-page")?.innerText.slice(0, 400));
    await shot(`${tag}-favorites-empty`);
    await tab("habits");
    await shot(`${tag}-habits-empty`);
  } else if (mode === "real") {
    await go("home");
    res.home = await js(() => [...document.querySelectorAll(".ho-section, .ho-hero")].map((s) => s.innerText.replace(/\n/g, " | ").slice(0, 300)));
    await shot(`${tag}-home`);
    await js(() => (document.querySelector(".workspace").scrollTop = 99999));
    await shot(`${tag}-home-bottom`);
  } else {
    // a hearted album, so Recently loved shows an "Album" tile
    const al = await app.invoke("favorites_summary", {});
    const albumId = al.recentlyLoved.find((r) => r.kind === "track" && r.albumId)?.albumId;
    if (albumId && !al.recentlyLoved.some((r) => r.kind === "album")) await app.invoke("fav_set", { kind: "album", ids: [albumId], on: true }).catch((e) => (res.albumErr = String(e)));
    for (const theme of ["light", "dark"]) {
      await prefs({ theme });
      await go("home");
      await shot(`${tag}-home-${theme}`);
      await go("favorites");
      await tab("overview");
      res.recent = await js(() => [...document.querySelectorAll(".fv-recent li, .fv-tiles li")].map((l) => l.innerText.replace(/\n/g, " | ")));
      await shot(`01-overview-1440-${theme}`);
      await tab("loved");
      await shot(`03-loved-1440-${theme}`);
      await tab("habits");
      await shot(`05-habits-1440-${theme}`);
      await js(() => (document.querySelector(".workspace").scrollTop = 99999));
      await shot(`05b-habits-1440-bottom-${theme}`);
      if (theme === "dark") break;
      await size(1100);
      await tab("overview");
      await shot(`02-overview-1100-${theme}`);
      await tab("loved");
      res.narrow = await js(() => document.querySelector(".fv-table")?.dataset.narrow);
      await shot(`04-loved-1100-${theme}`);
      await tab("habits");
      await shot(`06-habits-1100-${theme}`);
      await size(1440);
    }
    await prefs({ theme: "light", lang: "ar" });
    await app.sleep(1200);
    for (const [id, n] of [["overview", "01"], ["loved", "03"], ["habits", "05"]]) {
      await tab(id);
      await shot(`${n}r-${id}-rtl`);
    }
    await go("home");
    await shot(`${tag}-home-rtl`);
    await prefs({ lang: "en" });
  }
  res.errors = await app.evaluate("(window.__xcmpErrors ?? []).length");
  writeFileSync(`${S}/flook/gate-${tag}.json`, JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res, null, 1));
} finally {
  app.close();
}
