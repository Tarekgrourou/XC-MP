// Taskbar (1.1 Stage G CR-15; 1.2 CR-21): what Rust's taskbar.rs needs from the UI.
// - Icons: the sprite's prev / play / pause / next / ♥ (white, ink on a light taskbar), ♥ loved (state.favorite) and the two overlay badges
//   (paused, can't play), at the small-icon size for the window's DPI, as RGBA. Sent again when the DPI changes.
// - State: ♥ of the current track, the badge (paused / can't play / none) and the window title, on every change.
// - Love: the thumbnail's ♥ button toggles the current track like any other ♥.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isFav, setFavorites, subscribeFavorites } from "../library/collections";
import { getPlayerState, subscribePlayer } from "../library/player";
import { getPrefs, subscribePrefs } from "../prefs/prefs";

const cantPlay = () => {
  const tr = getPlayerState().track;
  return !!tr && (tr.missing || tr.unsupported || tr.offline);
};

/** The text colour of a theme, read from a hidden element carrying it. */
function inkOf(theme: "light" | "dark") {
  const el = document.createElement("div");
  el.dataset.theme = theme;
  el.style.display = "none";
  document.body.append(el);
  const ink = getComputedStyle(el).getPropertyValue("--text-primary").trim();
  el.remove();
  return ink;
}

/** A sprite symbol as a white image at `px` (for the canvas). */
async function spriteImage(name: string, px: number, color = "white"): Promise<HTMLImageElement | null> {
  const sym = document.getElementById(`xc-${name}`);
  if (!sym) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${sym.getAttribute("viewBox") ?? "0 0 24 24"}" color="${color}">${sym.innerHTML}</svg>`;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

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
  const white = light ? inkOf("light") : v("--text-on-accent");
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
  void listen("taskbar-love", () => {
    const tr = getPlayerState().track;
    if (tr && tr.id >= 0 && !tr.offline) void setFavorites("track", [tr.id], !isFav("track", tr.id, tr.favorite));
  });
}
