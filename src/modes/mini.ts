// Mini player window (XC-MiniPlayer · mini card, PB-04): its own undecorated window, 248 × 348, always on top by
// default, opened from the main window. The same app loads in it with ?mini (App.tsx). Playback state reaches
// both windows through the engine's events; prefs follow through the storage event (prefs.ts).
// Position: the window-state plugin restores the last one; the first time it opens in the bottom corner of the
// work area on the inline-end side (24 from the edges, as in the prototype).
import { getPrefs } from "../prefs/prefs";
import { openFullScreen, registerMiniOpener } from "./modes";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const cssPx = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));

async function showMini() {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const open = await WebviewWindow.getByLabel("mini");
  if (open) {
    await open.unminimize();
    await open.show();
    await open.setFocus();
    return;
  }
  const { currentMonitor } = await import("@tauri-apps/api/window");
  const w = cssPx("--mini-w");
  const h = cssPx("--mini-h");
  const edge = cssPx("--space-600");
  const m = await currentMonitor();
  let x: number | undefined;
  let y: number | undefined;
  if (m) {
    const s = m.scaleFactor;
    const area = m.workArea;
    const rtl = document.documentElement.dir === "rtl";
    x = rtl ? area.position.x / s + edge : (area.position.x + area.size.width) / s - w - edge;
    y = (area.position.y + area.size.height) / s - h - edge;
  }
  new WebviewWindow("mini", {
    url: "index.html?mini",
    title: "XC-MP", // strings-ok: product name
    width: w,
    height: h,
    x,
    y,
    resizable: false,
    maximizable: false,
    // no taskbar button of its own (T7), so it must not be minimised: there would be no way back
    minimizable: false,
    skipTaskbar: true,
    decorations: false,
    shadow: true,
    alwaysOnTop: getPrefs().miniTop,
    focus: true,
  });
}

/** Main window only: the mini player asks for full screen through an event. */
export function installMiniBridge() {
  if (!isTauri) return () => {};
  registerMiniOpener(() => void showMini());
  let off: (() => void) | undefined;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen("mini-full-screen", async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const main = getCurrentWindow();
      await main.unminimize();
      await main.show();
      await main.setFocus();
      openFullScreen();
    }).then((u) => (off = u)),
  );
  return () => off?.();
}
