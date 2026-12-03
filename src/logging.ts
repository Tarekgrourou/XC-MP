// Frontend errors go to the same local log file as the Rust side (tauri-plugin-log, LogDir target).
// Nothing is sent off the machine. Levels follow the plugin: 1 trace … 4 warn, 5 error.
import { invoke } from "@tauri-apps/api/core";

export function logLine(level: 4 | 5, message: string) {
  if (!("__TAURI_INTERNALS__" in window)) return;
  void invoke("plugin:log|log", { level, message: `[ui] ${message}`, location: location.search || "main" }).catch(() => {});
}

export function installErrorLogging() {
  window.addEventListener("error", (e) => logLine(5, `${e.message} (${e.filename}:${e.lineno}:${e.colno})`));
  window.addEventListener("unhandledrejection", (e) => logLine(5, `unhandled rejection: ${String(e.reason?.stack ?? e.reason)}`)); // strings-ok: log file text, not UI
}
