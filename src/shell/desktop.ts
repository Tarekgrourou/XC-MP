// Stage G (CR-14 / CR-15): Settings › General and the tooltip / taskbar labels go to Rust on start and on every
// change. 1.2 CR-20: the tray Controls menu is its own window (modes/TrayMenu.tsx); its Cover and Up next rows bring
// this window forward on Now playing (Info tab) or the queue ("tray-show").
// Rust reads prefs.json itself at start (tray and Close work before the UI loads); this keeps it current.
import { invoke } from "@tauri-apps/api/core";
import { getPrefs, setPrefs, subscribePrefs } from "../prefs/prefs";
import { t } from "../i18n";

let last = "";

function send() {
  const p = getPrefs();
  const cfg = { closeButton: p.closeButton, trayIcon: p.trayIcon, thumbButtons: p.thumbButtons, signIn: p.signIn, startMinimized: p.startMinimized, sleepMin: p.sleepMin, sleepFade: p.sleepFade, rtl: document.documentElement.dir === "rtl" };
  const labels = {
    play: t("pb.play"),
    pause: t("pb.pause"),
    next: t("pb.next"),
    previous: t("pb.previous"),
    playing: t("tray.playing"),
    paused: t("tray.paused"),
  };
  const key = JSON.stringify([cfg, labels]);
  if (key === last) return;
  last = key;
  void invoke("desktop_config", { cfg, labels }).catch(() => {});
}

/** Taskbar thumbnail buttons (CR-15): the sprite's prev / play / pause / next, white, at the small-icon size for the
 *  window's DPI, as RGBA for Rust to turn into icons. Sent again when the DPI changes (another monitor). */
async function sendTaskbarIcons() {
  const size = Math.round(16 * window.devicePixelRatio);
  const draw = async (name: string) => {
    const sym = document.getElementById(`xc-${name}`);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    if (!sym) return [];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${sym.getAttribute("viewBox") ?? "0 0 24 24"}" color="white">${sym.innerHTML}</svg>`;
    const img = new Image();
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await img.decode();
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, size, size);
    URL.revokeObjectURL(img.src);
    return Array.from(ctx.getImageData(0, 0, size, size).data);
  };
  const [prev, play, pause, next] = await Promise.all(["prev", "play", "pause", "next"].map(draw));
  await invoke("taskbar_icons", { size, prev, play, pause, next }).catch(() => {});
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", () => void sendTaskbarIcons(), { once: true });
}

export function startDesktopSync() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  send();
  subscribePrefs(send);
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<string>("tray-show", (e) => setPrefs({ panelOpen: true, panelTab: e.payload === "queue" ? "queue" : "info" })),
  );
  void sendTaskbarIcons().catch(() => {});
}
