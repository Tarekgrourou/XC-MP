// Stage G (CR-14 / CR-15): Settings › General and the tray menu labels go to Rust on start and on every change.
// Rust reads prefs.json itself at start (tray and Close work before the UI loads); this keeps it current.
import { invoke } from "@tauri-apps/api/core";
import { getPrefs, subscribePrefs } from "../prefs/prefs";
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
}
