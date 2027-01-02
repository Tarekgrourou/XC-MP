// Brings a window of the app to the front. In an automated run (the gates on a debug or bench build) it only shows it:
// src-tauri/src/dev_window.rs sets the flag, and a normal build has neither the flag nor this check.
import type { Window } from "@tauri-apps/api/window";

export const background = (import.meta.env.DEV || !!import.meta.env.VITE_BENCH) && typeof window !== "undefined" && "__xcmpBackground" in window;

export async function raise(w: Pick<Window, "isMinimized" | "unminimize" | "show" | "setFocus">) {
  if (background) {
    if (await w.isMinimized()) await w.unminimize();
    await w.show();
    return;
  }
  await w.unminimize();
  await w.show();
  await w.setFocus();
}
