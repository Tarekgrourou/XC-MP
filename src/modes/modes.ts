// Listening modes (PB-06, XC-MiniPlayer): the full-screen player (an overlay in the main window, with the window in
// Windows full screen), the mini player (its own always-on-top window) and Ambient (1.5 CR-58, over either the
// full-screen player or the app). Shortcuts: F11 full screen, Shift F11 Ambient, Ctrl M mini.
import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs } from "../prefs/prefs";
import { getPlayerState } from "../library/player";

type FsPanel = "lyrics" | "queue" | null;
interface FsState {
  open: boolean;
  panel: FsPanel;
  /** Ambient is open, and where it goes back to */
  amb: "fs" | "app" | null;
}

let fs: FsState = { open: false, panel: null, amb: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function osFullscreen(on: boolean) {
  if (!isTauri) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  await getCurrentWindow().setFullscreen(on);
}

/** Something to show: the full-screen player needs a track. */
const canOpenModes = () => !!getPlayerState().track;

export function openFullScreen() {
  if (!canOpenModes()) return;
  fs = { ...fs, open: true };
  setPrefs({ lmLast: "fs" });
  emit();
  void osFullscreen(true);
}

export function exitFullScreen() {
  if (!fs.open && !fs.amb) return;
  fs = { ...fs, open: false, amb: null };
  emit();
  void osFullscreen(false);
}

/** Ambient over the full-screen player, or over the app. `idle`: it started by itself, so it isn't "the last mode used". */
export function openAmbient(idle = false) {
  if (!canOpenModes() || fs.amb) return;
  fs = { ...fs, amb: fs.open ? "fs" : "app" };
  if (!idle) setPrefs({ lmLast: "amb" });
  emit();
  if (fs.amb === "app") void osFullscreen(true);
}

/** Back to where it came from. */
export function exitAmbient() {
  const from = fs.amb;
  if (!from) return;
  fs = { ...fs, amb: null };
  emit();
  if (from === "app") void osFullscreen(false);
}

/** L / Q: open a side panel, or close it when it is the one shown. */
export function toggleFsPanel(p: Exclude<FsPanel, null>) {
  fs = { ...fs, panel: fs.panel === p ? null : p };
  emit();
}
export function closeFsPanel() {
  fs = { ...fs, panel: null };
  emit();
}

export const useFullScreen = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => fs,
  );

// ---------- mini player (own window; filled in by mini.ts) ----------
let miniOpener: () => void = () => {};
export function registerMiniOpener(f: () => void) {
  miniOpener = f;
}
export function openMini() {
  if (!canOpenModes()) return;
  exitFullScreen();
  setPrefs({ lmLast: "mini" });
  miniOpener();
}

/** Play-bar artwork: the last mode used when the setting asks for it, else full screen. */
export function openLastMode() {
  const p = getPrefs();
  if (p.lmArtLast && p.lmLast === "mini") openMini();
  else if (p.lmArtLast && p.lmLast === "amb") openAmbient();
  else openFullScreen();
}

export function installModeShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.metaKey) return;
    if (e.key === "F11") {
      e.preventDefault();
      if (e.shiftKey) return openAmbient();
      return fs.open ? exitFullScreen() : openFullScreen();
    }
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "m") {
      e.preventDefault();
      openMini();
    }
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
