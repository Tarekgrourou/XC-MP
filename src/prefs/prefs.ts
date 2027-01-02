// Persisted UI preferences (README § State). The Tauri store is the source of truth;
// a localStorage mirror lets the first paint use the right theme before the store loads.
import { cleanRecent } from "../shell/search-text";
import { configureLocale } from "../i18n";
import { useSyncExternalStore } from "react";
import { TOKENS } from "../styles/token-names";
import { PANEL_LIMITS, clampWidth } from "../shell/layout-tokens";

export type Theme = "light" | "dark";
export type Accent = (typeof TOKENS.accents)[number];
export type Density = (typeof TOKENS.densities)[number];
type ArtRadius = (typeof TOKENS.artRadius)[number];
export type Lang = "en" | "ar";
export type PanelTab = "queue" | "info" | "lyrics";
type StartPage = "home" | "last" | "browse";
export type TopPage = "home" | "favorites" | "browse" | "albums";
export type ReplayGain = "off" | "track" | "album";
type QueueEnd = "stop" | "repeat";
type DirMode = "auto" | "ltr" | "rtl";
export type Digits = "western" | "arabic";
export type DateFormat = "dmy" | "mdy" | "iso";

export interface Prefs {
  theme: Theme;
  accent: Accent;
  density: Density;
  artRadius: ArtRadius;
  lang: Lang;
  /** Remembered widths; the effective width may be smaller while the window is narrow. */
  sidebarW: number;
  panelW: number;
  panelOpen: boolean;
  panelTab: PanelTab;
  /** Playback volume 0…1 (the engine applies a cubic curve) and mute; saved output device (null = system default). */
  volume: number;
  muted: boolean;
  outputId: string | null;
  /** All Music columns, widths, sort and saved views; validated by pages/all-music-view.ts. */
  allMusic: unknown;
  /** Browse (1.1): last tab, each tab's view and sort (browse-state.ts validates it) */
  browse: unknown;
  /** 1.3 Album page Tracks › Columns: the optional columns turned off (CR-23) */
  albumHide: ("rating" | "last")[];
  /** Playlist › Columns (1.3 CR-26): columns the user turned off */
  playlistHide: ("album" | "added" | "plays")[];
  /** Albums page: sort, direction, Quality (CR-03 classes) and source filters */
  albumsSort: "artist" | "title" | "year" | "added" | "lastPlayed" | "plays";
  albumsDir: 1 | -1;
  albumsFormat: "all" | "lossless" | "hiRes" | "lossy";
  albumsSource: number | null;
  /** Albums (CR-05): Grid · List · Split; covers across in Grid (3–7, null = fit the width); the Ctrl + scroll tip
   * was seen; List's optional columns */
  albumsView: "grid" | "list" | "split";
  albumsAcross: number | null;
  albumsTipSeen: boolean;
  /** 1.1 (CR-08): the first rating ever showed the "Show Rating column" toast */
  ratingTipSeen: boolean;
  /** Favorites › Play favorites › From (CR-17): remembered */
  favFrom: "loved" | "lovedFourUp" | "five";
  albumsListCols: ("plays" | "added" | "genre" | "source")[];
  /** Playlists page (CR-06) */
  playlistsSort: "updated" | "lastPlayed" | "name" | "created";
  /** the last searches that led somewhere, newest first, 8 at most (1.4 CR-48) */
  recentSearches: string[];
  /** Artists page: sort and direction */
  artistsSort: "name" | "plays" | "recent" | "added";
  artistsDir: 1 | -1;
  /** Settings › General: the page shown at start; `lastPage` is the last top-level page visited. */
  openOn: StartPage;
  lastPage: TopPage;
  /** Settings › Playback */
  replayGain: ReplayGain;
  queueEnd: QueueEnd;
  /** Settings › Library › Unavailable tracks: the default; the S-09 banner's Hide / Show changes it for the session. */
  hideUnavailable: boolean;
  /** Settings › Language & region (RTL board R-03): layout direction, digits (Arabic interface only), date order,
   *  and whether metadata keeps its own text direction (dir="auto") or follows the interface. */
  dirMode: DirMode;
  digits: Digits;
  dateFormat: DateFormat;
  detectDir: boolean;
  /** Listening modes (PB-06): the last mode used, and whether clicking the play-bar artwork opens it. */
  lmLast: "fs" | "mini" | "amb";
  lmArtLast: boolean;
  /** Settings › General › Full screen (1.5 CR-58): minutes without input before Ambient starts, and the screen stays on. */
  ambIdle: "off" | "1" | "3" | "10";
  ambAwake: boolean;
  /** Mini player window: always on top. */
  miniTop: boolean;
  /** Settings › General (CR-14): Close button, tray icon, taskbar thumbnail buttons, launch at sign-in (Start
   *  minimized = that launch opens to the tray), sleep timer default length (min) and fade at the end. */
  closeButton: "tray" | "quit";
  trayIcon: boolean;
  thumbButtons: boolean;
  /** 1.2 CR-21: window title "Title · Artist" while a track is loaded (taskbar, Alt+Tab). */
  trackInTitle: boolean;
  signIn: boolean;
  startMinimized: boolean;
  sleepMin: number;
  sleepFade: boolean;
  /** Sidebar Pinned grid (CR-19): header ⋯ Show all (true) / Show two rows (false). */
  pinsAll: boolean;
}

/** Sleep timer lengths, minutes (tray menu and Settings › General › Default length). */
export const SLEEP_LENGTHS = [15, 30, 45, 60, 90, 120];

const DEFAULTS: Prefs = { theme: "light", accent: "cobalt", density: "balanced", artRadius: "6", lang: "en",
  sidebarW: PANEL_LIMITS.sidebar.def,
  panelW: PANEL_LIMITS.panel.def,
  panelOpen: true,
  panelTab: "queue",
  volume: 0.7,
  muted: false,
  outputId: null,
  allMusic: null,
  browse: null,
  albumHide: [],
  playlistHide: [],
  albumsSort: "artist",
  albumsDir: 1,
  albumsFormat: "all",
  albumsSource: null,
  albumsView: "grid",
  albumsAcross: null,
  albumsTipSeen: false,
  ratingTipSeen: false,
  favFrom: "loved",
  albumsListCols: [],
  playlistsSort: "updated",
  recentSearches: [],
  artistsSort: "name",
  artistsDir: 1,
  openOn: "home",
  lastPage: "home",
  replayGain: "track",
  queueEnd: "stop",
  hideUnavailable: false,
  dirMode: "auto",
  digits: "western",
  dateFormat: "dmy",
  detectDir: true,
  lmLast: "fs",
  lmArtLast: true,
  ambIdle: "3",
  ambAwake: true,
  miniTop: true,
  closeButton: "tray",
  trayIcon: true,
  thumbButtons: true,
  trackInTitle: true,
  signIn: false,
  startMinimized: false,
  sleepMin: 30,
  sleepFade: true,
  pinsAll: false,
};
const CACHE_KEY = "xcmp.prefs";
const STORE_FILE = "prefs.json";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function readCache(): Prefs {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function sanitize(p: Partial<Prefs>): Prefs {
  return {
    theme: pick(p.theme, ["light", "dark"] as const, DEFAULTS.theme),
    accent: pick(p.accent, TOKENS.accents, DEFAULTS.accent),
    density: pick(p.density, TOKENS.densities, DEFAULTS.density),
    artRadius: pick(p.artRadius, TOKENS.artRadius, DEFAULTS.artRadius),
    lang: pick(p.lang, ["en", "ar"] as const, DEFAULTS.lang),
    sidebarW: typeof p.sidebarW === "number" ? clampWidth("sidebar", p.sidebarW) : DEFAULTS.sidebarW,
    panelW: typeof p.panelW === "number" ? clampWidth("panel", p.panelW) : DEFAULTS.panelW,
    panelOpen: typeof p.panelOpen === "boolean" ? p.panelOpen : DEFAULTS.panelOpen,
    panelTab: pick(p.panelTab, ["queue", "info", "lyrics"] as const, DEFAULTS.panelTab),
    volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : DEFAULTS.volume,
    muted: typeof p.muted === "boolean" ? p.muted : DEFAULTS.muted,
    outputId: typeof p.outputId === "string" ? p.outputId : null,
    allMusic: p.allMusic && typeof p.allMusic === "object" ? p.allMusic : null,
    browse: p.browse && typeof p.browse === "object" ? p.browse : null,
    albumHide: Array.isArray(p.albumHide) ? [...new Set(p.albumHide.filter((x): x is "rating" | "last" => x === "rating" || x === "last"))] : [],
    playlistHide: Array.isArray(p.playlistHide) ? [...new Set(p.playlistHide.filter((x): x is "album" | "added" | "plays" => x === "album" || x === "added" || x === "plays"))] : [],
    albumsSort: pick(p.albumsSort, ["artist", "title", "year", "added", "lastPlayed", "plays"] as const, DEFAULTS.albumsSort),
    albumsDir: p.albumsDir === -1 ? -1 : 1,
    // 1.0 "flac" is Lossless now (CR-03 classes)
    albumsFormat: pick((p.albumsFormat as string) === "flac" ? "lossless" : p.albumsFormat, ["all", "lossless", "hiRes", "lossy"] as const, DEFAULTS.albumsFormat),
    albumsSource: typeof p.albumsSource === "number" ? p.albumsSource : null,
    albumsView: pick(p.albumsView, ["grid", "list", "split"] as const, DEFAULTS.albumsView),
    albumsAcross: typeof p.albumsAcross === "number" && p.albumsAcross >= 3 && p.albumsAcross <= 7 ? Math.round(p.albumsAcross) : null,
    albumsTipSeen: p.albumsTipSeen === true,
    ratingTipSeen: p.ratingTipSeen === true,
    favFrom: p.favFrom === "lovedFourUp" || p.favFrom === "five" ? p.favFrom : "loved",
    albumsListCols: Array.isArray(p.albumsListCols) ? (["plays", "added", "genre", "source"] as const).filter((c) => (p.albumsListCols as unknown[]).includes(c)) : [],
    playlistsSort: pick(p.playlistsSort, ["updated", "lastPlayed", "name", "created"] as const, DEFAULTS.playlistsSort),
    recentSearches: cleanRecent(p.recentSearches),
    artistsSort: pick(p.artistsSort, ["name", "plays", "recent", "added"] as const, DEFAULTS.artistsSort),
    artistsDir: p.artistsDir === -1 ? -1 : 1,
    // 1.0 "all-music" / "artists" pages live in Browse now
    openOn: pick((p.openOn as string) === "all-music" ? "browse" : p.openOn, ["home", "last", "browse"] as const, DEFAULTS.openOn),
    lastPage: pick(["all-music", "artists"].includes(p.lastPage as string) ? "browse" : p.lastPage, ["home", "favorites", "browse", "albums"] as const, DEFAULTS.lastPage),
    replayGain: pick(p.replayGain, ["off", "track", "album"] as const, DEFAULTS.replayGain),
    queueEnd: pick(p.queueEnd, ["stop", "repeat"] as const, DEFAULTS.queueEnd),
    hideUnavailable: typeof p.hideUnavailable === "boolean" ? p.hideUnavailable : DEFAULTS.hideUnavailable,
    dirMode: pick(p.dirMode, ["auto", "ltr", "rtl"] as const, DEFAULTS.dirMode),
    digits: pick(p.digits, ["western", "arabic"] as const, DEFAULTS.digits),
    dateFormat: pick(p.dateFormat, ["dmy", "mdy", "iso"] as const, DEFAULTS.dateFormat),
    detectDir: typeof p.detectDir === "boolean" ? p.detectDir : DEFAULTS.detectDir,
    lmLast: pick(p.lmLast, ["fs", "mini", "amb"] as const, DEFAULTS.lmLast),
    lmArtLast: typeof p.lmArtLast === "boolean" ? p.lmArtLast : DEFAULTS.lmArtLast,
    ambIdle: pick(p.ambIdle, ["off", "1", "3", "10"] as const, DEFAULTS.ambIdle),
    ambAwake: typeof p.ambAwake === "boolean" ? p.ambAwake : DEFAULTS.ambAwake,
    miniTop: typeof p.miniTop === "boolean" ? p.miniTop : DEFAULTS.miniTop,
    closeButton: pick(p.closeButton, ["tray", "quit"] as const, DEFAULTS.closeButton),
    trayIcon: typeof p.trayIcon === "boolean" ? p.trayIcon : DEFAULTS.trayIcon,
    thumbButtons: typeof p.thumbButtons === "boolean" ? p.thumbButtons : DEFAULTS.thumbButtons,
    trackInTitle: typeof p.trackInTitle === "boolean" ? p.trackInTitle : DEFAULTS.trackInTitle,
    signIn: typeof p.signIn === "boolean" ? p.signIn : DEFAULTS.signIn,
    startMinimized: typeof p.startMinimized === "boolean" ? p.startMinimized : DEFAULTS.startMinimized,
    sleepMin: SLEEP_LENGTHS.includes(p.sleepMin as number) ? (p.sleepMin as number) : DEFAULTS.sleepMin,
    sleepFade: typeof p.sleepFade === "boolean" ? p.sleepFade : DEFAULTS.sleepFade,
    pinsAll: p.pinsAll === true,
  };
}

let state: Prefs = readCache();
const listeners = new Set<() => void>();

export function applyPrefs(p: Prefs = state) {
  const el = document.documentElement;
  el.dataset.theme = p.theme;
  el.dataset.accent = p.accent;
  el.dataset.density = p.density;
  el.dataset.artRadius = p.artRadius;
  el.lang = p.lang;
  el.dir = p.dirMode === "auto" ? (p.lang === "ar" ? "rtl" : "ltr") : p.dirMode;
  el.dataset.detectDir = p.detectDir ? "on" : "off";
  configureLocale(p.lang, p.digits, p.dateFormat);
}

async function storeHandle() {
  const { load } = await import("@tauri-apps/plugin-store");
  const { invoke } = await import("@tauri-apps/api/core");
  // a throwaway DB (benches, gates) gets its own prefs file; normal runs use STORE_FILE in the app data folder
  const file = await invoke<string>("prefs_file").catch(() => STORE_FILE);
  return load(file, { autoSave: 200, defaults: {} });
}

export function setPrefs(patch: Partial<Prefs>) {
  state = sanitize({ ...state, ...patch });
  applyPrefs(state);
  localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
  if (isTauri) void storeHandle().then((s) => s.set("prefs", state));
}

/** Another window (the mini player, or main) changed the prefs: follow theme, language and the rest. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== CACHE_KEY || !e.newValue) return;
    try {
      state = sanitize(JSON.parse(e.newValue));
    } catch {
      return;
    }
    applyPrefs(state);
    listeners.forEach((l) => l());
  });
}

/** Reconcile with the Tauri store once at startup (it wins over the cache). */
export async function hydratePrefs() {
  if (!isTauri) return;
  const s = await storeHandle();
  const saved = await s.get<Partial<Prefs>>("prefs");
  if (saved) setPrefs(saved);
}

/** Change listener outside React (engine settings follow prefs). */
export function subscribePrefs(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Defaults, for the Settings "modified" dot. */
export const PREF_DEFAULTS: Readonly<Prefs> = DEFAULTS;

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );
}

/** Current prefs outside React (keyboard shortcuts). */
export const getPrefs = (): Prefs => state;
