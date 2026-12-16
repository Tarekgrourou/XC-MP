// Stage G (CR-14 / CR-15): Settings › General and the tooltip / taskbar labels go to Rust on start and on every
// change. 1.2 CR-20: the tray Controls menu is its own window (modes/TrayMenu.tsx); its Cover and Up next rows bring
// this window forward on Now playing (Info tab) or the queue ("tray-show").
// Rust reads prefs.json itself at start (tray and Close work before the UI loads); this keeps it current.
import { invoke } from "@tauri-apps/api/core";
import { getPrefs, setPrefs, subscribePrefs } from "../prefs/prefs";
import { t } from "../i18n";
import { startTaskbarSync } from "./taskbar";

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
    love: t("tb.love"),
    unlove: t("tb.unlove"),
    cantPlay: t("tb.cantPlay"),
  };
  const key = JSON.stringify([cfg, labels]);
  if (key === last) return;
  last = key;
  void invoke("desktop_config", { cfg, labels }).catch(() => {});
}

export function startDesktopSync() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  send();
  subscribePrefs(send);
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<string>("tray-show", (e) => setPrefs({ panelOpen: true, panelTab: e.payload === "queue" ? "queue" : "info" })),
  );
  startTaskbarSync();
}
