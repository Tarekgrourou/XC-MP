// What Ambient asks Windows (src-tauri/src/ambient.rs).
import { invoke } from "@tauri-apps/api/core";

const inApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const ambientHost = {
  /** keep the screen on, or stop; answers whether it is kept on */
  awake: (on: boolean) => (inApp ? invoke<boolean>("ambient_awake", { on }).catch(() => false) : Promise.resolve(false)),
  /** Windows' short time uses 24 hours */
  clock24: () => (inApp ? invoke<boolean>("clock_24h").catch(() => true) : Promise.resolve(true)),
};

// a page that was reloaded with Ambient open never said stop
if (inApp && !new URLSearchParams(window.location.search).has("mini")) void ambientHost.awake(false);
