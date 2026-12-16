// Taskbar (1.1 Stage G CR-15; 1.2 CR-21 · T2): what Rust's taskbar.rs needs from the UI.
// - Icons: the sprite's prev / play / pause / next / ♥ (white, ink on a light taskbar), ♥ loved (state.favorite) and the two overlay badges
//   (paused, can't play), at the small-icon size for the window's DPI, as RGBA. Sent again when the DPI changes.
// - State: ♥ of the current track, the badge (paused / can't play / none) and the window title, on every change.
// - Picture: when the taskbar asks for the thumbnail ("taskbar-thumb", only while it is open) the Now playing card is
//   drawn at that size (taskbar-thumb.ts) and sent back.
// - Love: the thumbnail's ♥ button toggles the current track like any other ♥.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { artIdOf, artUrl } from "../library/albums";
import { isFav, setFavorites, subscribeFavorites } from "../library/collections";
import { getPlayerState, getPosition, getQueue, subscribePlayer } from "../library/player";
import { getPrefs, subscribePrefs } from "../prefs/prefs";
import { t } from "../i18n";
import { drawThumb, spriteImage, thumbColors, type ThumbModel, type ThumbState } from "./taskbar-thumb";

const cantPlay = () => {
  const tr = getPlayerState().track;
  return !!tr && (tr.missing || tr.unsupported || tr.offline);
};

/** Icon pixels (RGBA) of a sprite symbol, optionally on a filled circle (the overlay badges). */
async function iconPixels(name: string, size: number, color: string, disc?: string) {
  const img = await spriteImage(name, size, color);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx || !img) return [];
  if (disc) {
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    const g = size * 0.62;
    ctx.drawImage(img, (size - g) / 2, (size - g) / 2, g, g);
  } else {
    ctx.drawImage(img, 0, 0, size, size);
  }
  return Array.from(ctx.getImageData(0, 0, size, size).data);
}

async function sendIcons() {
  const size = Math.round(16 * window.devicePixelRatio);
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  // glyphs follow the Windows taskbar: ink on a light taskbar, white on a dark one
  const light = await invoke<boolean>("taskbar_theme").catch(() => false);
  const white = light ? thumbColors(true, getPrefs().accent).ink : v("--text-on-accent");
  const [prev, play, pause, next, love, loved, badgePaused, badgeWarn] = await Promise.all([
    iconPixels("prev", size, white),
    iconPixels("play", size, white),
    iconPixels("pause", size, white),
    iconPixels("next", size, white),
    iconPixels("heart", size, white),
    iconPixels("heartf", size, v("--state-favorite")),
    iconPixels("pause", size, white, v("--text-secondary")),
    iconPixels("warn", size, white, v("--status-warning")),
  ]);
  await invoke("taskbar_icons", { size, prev, play, pause, next, love, loved, badgePaused, badgeWarn }).catch(() => {});
}

let lastState = "";
function sendState() {
  const s = getPlayerState();
  const tr = s.track;
  const badge = !tr ? "none" : cantPlay() ? "warn" : s.state === "paused" ? "paused" : "none";
  const args = {
    loved: !!tr && tr.id >= 0 && isFav("track", tr.id, tr.favorite),
    badge,
    showTitle: getPrefs().trackInTitle,
    title: tr?.title ?? null,
    artist: tr?.artist ?? null,
  };
  const key = JSON.stringify(args);
  if (key === lastState) return;
  lastState = key;
  void invoke("taskbar_state", args).catch(() => {});
}

// ---------- the picture ----------
const covers = new Map<number, Promise<HTMLImageElement | null>>();
function cover(id: number | undefined, px: 256 | 512): Promise<HTMLImageElement | null> {
  if (id === undefined) return Promise.resolve(null);
  const key = id * 2 + (px === 512 ? 1 : 0);
  let p = covers.get(key);
  if (!p) {
    const img = new Image();
    img.crossOrigin = "anonymous"; // xcart sends Access-Control-Allow-Origin: the canvas stays readable
    img.src = artUrl(id, px, 0);
    p = img.decode().then(
      () => img,
      () => null,
    );
    if (covers.size > 8) covers.clear();
    covers.set(key, p);
  }
  return p;
}
let glyphs: Promise<{ note: HTMLImageElement | null; disc: HTMLImageElement | null }> | null = null;

/** The Now playing card for the current state, `width` × `height` device px, as RGBA. */
export async function renderThumb(width: number, height: number, light: boolean) {
  const s = getPlayerState();
  const tr = s.track;
  const state: ThumbState = !tr ? "none" : cantPlay() ? "error" : s.state === "playing" ? "playing" : "paused";
  const last = getQueue()?.history[0];
  glyphs ??= Promise.all([spriteImage("note", 96), spriteImage("disc", 96)]).then(([note, disc]) => ({ note, disc }));
  const model: ThumbModel = {
    state,
    title: tr?.title,
    artist: tr?.artist,
    album: tr?.album,
    posMs: getPosition(),
    durMs: s.durationMs || (tr?.durationSec ?? 0) * 1000,
    // the cover is 0.66h: 512 px source above a 128 px cover (150 % and up), so it is only ever scaled down a little
    cover: await cover(artIdOf(tr), height * 0.66 > 128 ? 512 : 256),
    last: last ? t("tb.last", { title: [last.title, last.artist].filter(Boolean).join(" · ") }) : undefined,
    rtl: document.documentElement.dir === "rtl",
    labels: { playing: t("tray.playing"), paused: t("tray.paused"), loading: t("tb.loading"), error: t("tb.cantPlay"), nothing: t("pb.nothing") },
  };
  // canvas text only uses Plex once its faces are loaded (fallback glyphs look thin and blurry)
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim();
  await Promise.all([document.fonts.load(`600 12px ${font}`), document.fonts.load(`400 12px ${font}`)]).catch(() => {});
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawThumb(ctx, width, height, model, thumbColors(light, getPrefs().accent), await glyphs);
  return Array.from(ctx.getImageData(0, 0, width, height).data);
}

/** Dev test picture: 1 px black / white columns (left half) and rows (right half). Rescaling turns them grey. */
function stripes(width: number, height: number) {
  const out: number[] = new Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const v = (x < width / 2 ? x : y) % 2 ? 255 : 0;
      out.splice((y * width + x) * 4, 4, v, v, v, 255);
    }
  return out;
}

export function startTaskbarSync() {
  void sendIcons().catch(() => {});
  // again on a new DPI (another monitor) and when the taskbar turns light / dark
  const watchDpi = () => matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", () => (void sendIcons().catch(() => {}), watchDpi()), { once: true });
  watchDpi();
  let themeAt = 0;
  void listen<boolean>("taskbar-theme", () => {
    // WM_SETTINGCHANGE comes in bursts: once is enough
    if (performance.now() - themeAt < 1000) return;
    themeAt = performance.now();
    void sendIcons().catch(() => {});
  });
  sendState();
  subscribePlayer(sendState);
  subscribeFavorites(sendState);
  subscribePrefs(sendState);
  void listen<{ width: number; height: number; light: boolean; test?: boolean }>("taskbar-thumb", async (e) => {
    const { width, height, light, test } = e.payload;
    if (!width || !height) return;
    // Windows asks for "at most" this size but its frame shows a little less (measured: 200 × 113 asked, ~195 × 110
    // shown at 100 %) and shrinks a full-size picture to fit, which blurs every edge. A picture that fits is shown
    // 1 : 1, so the card is drawn at the shown size.
    const [fw, fh] = [Math.floor(Math.min(width - 5, width * 0.97)), Math.floor(Math.min(height - 3, height * 0.97))];
    const rgba = test ? stripes(fw, fh) : await renderThumb(fw, fh, light).catch(() => null);
    // no picture: Rust gives up after a while and Windows' own preview returns
    if (rgba) await invoke("taskbar_thumb", { width: fw, height: fh, rgba }).catch(() => {});
  });
  void listen("taskbar-love", () => {
    const tr = getPlayerState().track;
    if (tr && tr.id >= 0 && !tr.offline) void setFavorites("track", [tr.id], !isFav("track", tr.id, tr.favorite));
  });
}
