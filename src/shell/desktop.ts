// Stage G (CR-14 / CR-15): Settings › General and the tray menu labels go to Rust on start and on every change.
// Rust reads prefs.json itself at start (tray and Close work before the UI loads); this keeps it current.
import { invoke } from "@tauri-apps/api/core";
import { SLEEP_LENGTHS, getPrefs, subscribePrefs } from "../prefs/prefs";
import { t } from "../i18n";

let last = "";

function send() {
  const p = getPrefs();
  const cfg = { closeButton: p.closeButton, trayIcon: p.trayIcon, thumbButtons: p.thumbButtons, signIn: p.signIn, startMinimized: p.startMinimized, sleepMin: p.sleepMin, sleepFade: p.sleepFade };
  const labels = {
    play: t("pb.play"),
    pause: t("pb.pause"),
    next: t("pb.next"),
    previous: t("pb.previous"),
    show: t("tray.show"),
    quit: t("tray.quit"),
    playing: t("tray.playing"),
    paused: t("tray.paused"),
    sleep: t("set.grp.sleep"),
    sleepOff: t("tray.sleepOff"),
    sleepDefault: t("tray.sleepDefault"),
    sleepLeft: t("tray.sleepLeft", { n: "{n}" }), // Rust fills in the minutes
    sleepLens: SLEEP_LENGTHS.map((n) => t("set.sleep.min", { n })),
    arabicDigits: p.lang === "ar" && p.digits === "arabic",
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
  void sendTaskbarIcons().catch(() => {});
}
