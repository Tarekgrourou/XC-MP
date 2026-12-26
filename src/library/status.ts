// Library status for the shell: sources, scan progress, counts. Fed by Tauri events
// ("scan-progress", "library-changed"); the mock backend reports one fake source.
import { t } from "../i18n";
import { useSyncExternalStore } from "react";
import { usingRealLibrary } from "./client";
import { getPrefs } from "../prefs/prefs";
import { latest } from "./latest";
import { act, pushInfoToast } from "./player";

/** offline: the drive is gone (S-09). not_found: the drive is there, the folder is not (renamed or moved). */
export type SourceStatus = "scanning" | "ok" | "cant_read" | "offline" | "not_found";
export const isUnavailable = (s: SourceInfo) => s.status === "offline" || s.status === "not_found";

export interface SourceInfo {
  id: number;
  path: string;
  status: SourceStatus;
  issue?: string | null;
  tracks: number;
  missing: number;
  unsupported: number;
  albums: number;
  lastScan?: number | null;
}

export interface ScanProgress {
  sourceId: number;
  phase: "walking" | "reading" | "finishing" | "done";
  found: number;
  read: number;
  toRead: number;
}

export interface LibraryStatus {
  loaded: boolean;
  total: number;
  /** playable tracks in no library folder (dropped files) */
  loose: number;
  sources: SourceInfo[];
  /** rc2-3: the dropped-files source (files outside every library folder), listed under Sources while it holds tracks */
  dropped: SourceInfo | null;
  scanning: ScanProgress | null;
  paused: boolean;
}

let state: LibraryStatus = usingRealLibrary
  ? { loaded: false, total: 0, loose: 0, sources: [], dropped: null, scanning: null, paused: false }
  : {
      loaded: true,
      total: 100_000,
      loose: 0,
      dropped: null,
      sources: [{ id: 1, path: "Generated library (mock)", status: "ok", tracks: 100_000, missing: 0, unsupported: 0, albums: 0, lastScan: Date.now() }], // strings-ok: browser preview only
      scanning: null,
      paused: false,
    };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const invoke = () => import("@tauri-apps/api/core").then((m) => m.invoke);

const newest = latest();
export async function refreshStatus() {
  if (!usingRealLibrary) return;
  const asked = invoke().then((i) => i<Omit<LibraryStatus, "loaded">>("library_status"));
  await newest(asked, (s) => {
    state = { ...s, loaded: true };
    emit();
  });
}

const scanEnds = new Set<() => void>();
/** A scan ended without a change (one with changes refreshes the pages). */
export const onScanEnded = (l: () => void) => (scanEnds.add(l), () => void scanEnds.delete(l));

let started = false;
function start() {
  if (started || !usingRealLibrary) return;
  started = true;
  void refreshStatus();
  void import("@tauri-apps/api/event").then(({ listen }) => {
    void listen<ScanProgress>("scan-progress", (e) => {
      state = { ...state, scanning: e.payload.phase === "done" ? null : e.payload };
      emit();
      if (e.payload.phase === "done") void refreshStatus();
    });
    void listen("library-changed", () => void refreshStatus());
    // nothing changed: only the scan state is new, and covers that had to wait can be made now
    void listen("scan-ended", () => {
      void refreshStatus();
      scanEnds.forEach((l) => l());
    });
  });
}

export function useLibraryStatus(): LibraryStatus {
  start();
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

/** S-01: no library folders and no dropped files. */
export const firstRunOf = (s: LibraryStatus) => s.loaded && s.sources.length === 0 && s.loose === 0;
export const isFirstRun = () => firstRunOf(state);

// ---------- actions ----------
const run = (cmd: string, args?: Record<string, unknown>) => act(invoke().then((i) => i(cmd, args)));
export const sourceName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export async function pickAndAddFolder() {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const dir = await open({ directory: true, multiple: false });
  if (typeof dir === "string") await addFolder(dir);
}

export async function addFolder(path: string) {
  try {
    await (await invoke())("source_add", { path });
  } catch (e) {
    // A1: a folder inside a source (or a source itself) is already in the library
    const msg = String(e);
    if (msg === "source-exists") pushInfoToast({ text: t("src.exists") });
    else if (msg.startsWith("source-inside:")) pushInfoToast({ text: t("src.inside", { parent: msg.slice("source-inside:".length) }) });
    else {
      pushInfoToast({ text: t("action.failed"), failed: true });
      throw e;
    }
  }
  await refreshStatus();
}

export async function setScanPaused(paused: boolean) {
  await run("scan_pause", { paused });
  state = { ...state, paused };
  emit();
}

/** S-08 "Remove": explicit, confirmed with the number of tracks that leave the library. */
export async function removeSource(s: SourceInfo) {
  const { confirm } = await import("../ui/Confirm");
  // tracks, favorites and playlist entries that leave the library with the source
  const [n, favs, entries] = await (await invoke())<[number, number, number]>("source_impact", { id: s.id }).catch(() => [s.tracks + s.unsupported, 0, 0] as [number, number, number]);
  const ok = await confirm({
    title: t("src.removeTitle"),
    body: [t("src.removeBody", { name: s.path ? sourceName(s.path) : t("src.dropped"), n }), t("src.removeFavs", { n: favs }), t("src.removePl", { n: entries }), t("src.removeFiles")].join(" "),
    confirmLabel: t("src.remove"),
    cancelLabel: t("src.cancel"),
  });
  if (!ok) return;
  await run("source_remove", { id: s.id });
  await refreshStatus();
}

/** Settings › Library › Rescan: one source, incremental. */
export async function rescanSource(s: SourceInfo) {
  await run("source_rescan", { id: s.id });
  await refreshStatus();
}

/** S-08 "Grant access…" re-opens the picker on that folder; S-09 "Locate…" points a source at its new path. */
export async function regrantSource(s: SourceInfo) {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const dir = await open({ directory: true, multiple: false, defaultPath: s.path });
  if (typeof dir !== "string") return;
  if (dir === s.path) await run("rescan");
  else await run("source_relocate", { id: s.id, newPath: dir });
  await refreshStatus();
}

// ---------- S-09 "Hide unavailable" (session only) ----------
let hideUnavailable = getPrefs().hideUnavailable;
const hideListeners = new Set<() => void>();
export function setHideUnavailable(v: boolean) {
  hideUnavailable = v;
  hideListeners.forEach((l) => l());
}
export function useHideUnavailable() {
  return useSyncExternalStore(
    (l) => (hideListeners.add(l), () => hideListeners.delete(l)),
    () => hideUnavailable,
  );
}
