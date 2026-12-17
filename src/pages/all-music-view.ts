// All Music table configuration: optional columns (dmp50-logic.js COLS), their order and widths, sort,
// and saved views (Default, Listening, Audit · formats from dmp50-v2.js, plus the user's own).
// Persisted in prefs.allMusic. Title, Time, favorite and ⋯ are fixed columns.
import { useSyncExternalStore } from "react";
import type { MessageKey } from "../i18n";
import { getPrefs, setPrefs, type Density } from "../prefs/prefs";
import type { SortKey, SortSpec } from "../library/types";
import { TOKENS } from "../styles/token-names";
import { onShowRatingColumn } from "../library/rating";

export type ColId =
  | "artist" | "album" | "year" | "genre" | "format" | "bitrate" | "sampleRate"
  | "plays" | "added" | "lastPlayed" | "filename" | "path" | "size" | "rating";

export interface ColDef {
  id: ColId;
  label: MessageKey;
  /** drop priority when narrow: lowest goes first */
  p: number;
  /** fixed width token, or a flex column with `flex` fr above `min` */
  w?: string;
  min: string;
  flex?: number;
  /** numbers align to the end */
  end?: boolean;
  /** fixed width = `w` × span (Rating: 5 × 24 targets) */
  span?: number;
}

/** Columns menu order (prototype list). 1.1 CR-08: Rating, off by default, 120 px = 5 × 24 targets. */
export const COLS: ColDef[] = [
  { id: "artist", label: "col.artist", p: 90, min: "--col-artist-min", flex: 1.2 },
  { id: "album", label: "col.album", p: 80, min: "--col-album-min", flex: 1.2 },
  { id: "year", label: "col.year", p: 50, w: "--col-year-w", min: "--col-year-min", end: true },
  { id: "genre", label: "col.genre", p: 40, w: "--col-genre-w", min: "--col-genre-w" },
  { id: "format", label: "col.format", p: 70, w: "--col-format-w", min: "--col-format-min" },
  { id: "bitrate", label: "col.bitrate", p: 35, w: "--col-bitrate-w", min: "--col-bitrate-w", end: true },
  { id: "sampleRate", label: "col.sampleRate", p: 34, w: "--col-rate-w", min: "--col-rate-w", end: true },
  { id: "plays", label: "col.plays", p: 33, w: "--col-plays-w", min: "--col-plays-w", end: true },
  { id: "added", label: "col.added", p: 55, w: "--col-added-w", min: "--col-added-w" },
  { id: "lastPlayed", label: "col.lastPlayed", p: 32, w: "--col-last-w", min: "--col-last-w" },
  { id: "filename", label: "col.filename", p: 96, min: "--col-filename-min", flex: 1.4 },
  { id: "path", label: "col.path", p: 31, min: "--col-path-min", flex: 1.4 },
  { id: "size", label: "col.size", p: 60, w: "--col-size-w", min: "--col-size-w", end: true },
  { id: "rating", label: "col.rating", p: 65, w: "--control-xs", min: "--control-xs", span: 5 },
];
export const COL = Object.fromEntries(COLS.map((c) => [c.id, c])) as Record<ColId, ColDef>;
const COL_IDS = COLS.map((c) => c.id);

export interface ViewConfig {
  cols: ColId[];
  widths: Partial<Record<ColId, number>>;
  sort: SortSpec;
  /** null: the view leaves row density as it is */
  density: Density | null;
}
export interface SavedView {
  id: string;
  /** built-in names are catalogue keys; user views carry their own name */
  name: string;
  builtin?: MessageKey;
  cfg: ViewConfig;
}

/** 1.3 CR-22 N11: # · Title · Artist · Album · Format · Plays · Time (Title, Time, ♥ and ⋯ are fixed). */
const DEFAULT_CFG: ViewConfig = { cols: ["artist", "album", "format", "plays"], widths: {}, sort: { key: "artist", dir: 1 }, density: null };
/** the default before 1.3: a saved set still equal to it moves to the new default, any other set is the user's */
const OLD_DEFAULT_COLS = ["artist", "album", "year", "format"];
/** prefs.allMusic.v: 2 once the N11 migration ran */
const VERSION = 2;

/** N11: the current columns move to the new default only if they still equal the old default (pure, for checks). */
export function migrateCols(cols: ColId[], v: unknown): ColId[] {
  if (v === VERSION) return cols;
  return cols.join() === OLD_DEFAULT_COLS.join() ? [...DEFAULT_CFG.cols] : cols;
}
export const BUILTIN: SavedView[] = [
  { id: "default", name: "default", builtin: "view.default", cfg: DEFAULT_CFG },
  // dmp50-v2.js tv.views v2 / v3 (Rating dropped: no data in v1). Listening: newest first (build correction, design CHANGELOG)
  { id: "listening", name: "listening", builtin: "view.listening", cfg: { cols: ["artist", "album", "plays", "lastPlayed"], widths: {}, sort: { key: "lastPlayed", dir: -1 }, density: "compact" } },
  { id: "audit", name: "audit", builtin: "view.audit", cfg: { cols: ["artist", "album", "format", "sampleRate", "bitrate", "size"], widths: {}, sort: { key: "format", dir: 1 }, density: "compact" } },
];

export interface AllMusicState {
  active: string;
  current: ViewConfig;
  saved: SavedView[];
  /** prefs schema version (N11 migration) */
  v?: number;
}

const SORT_KEYS: SortKey[] = ["title", "artist", "album", "year", "duration", "format", "genre", "bitrate", "sampleRate", "plays", "added", "lastPlayed", "filename", "path", "size", "rating", "library"];

function cleanCfg(c: unknown): ViewConfig | null {
  if (!c || typeof c !== "object") return null;
  const o = c as Partial<ViewConfig>;
  const cols = Array.isArray(o.cols) ? o.cols.filter((x, i, a): x is ColId => COL_IDS.includes(x as ColId) && a.indexOf(x) === i) : DEFAULT_CFG.cols;
  const widths: ViewConfig["widths"] = {};
  if (o.widths && typeof o.widths === "object")
    for (const [k, v] of Object.entries(o.widths)) if (COL_IDS.includes(k as ColId) && typeof v === "number" && v > 0) widths[k as ColId] = Math.round(v);
  const sort: SortSpec =
    o.sort && SORT_KEYS.includes(o.sort.key) && (o.sort.dir === 1 || o.sort.dir === -1) ? { key: o.sort.key, dir: o.sort.dir } : DEFAULT_CFG.sort;
  const density = TOKENS.densities.includes(o.density as Density) ? (o.density as Density) : null;
  return { cols, widths, sort, density };
}

function load(): AllMusicState {
  const raw = getPrefs().allMusic as Partial<AllMusicState> | null;
  const saved = Array.isArray(raw?.saved)
    ? raw.saved.flatMap((v) => {
        const cfg = cleanCfg(v?.cfg);
        return cfg && typeof v.id === "string" && typeof v.name === "string" && !BUILTIN.some((b) => b.id === v.id) ? [{ id: v.id, name: v.name, cfg }] : [];
      })
    : [];
  const all = [...BUILTIN, ...saved];
  const active = typeof raw?.active === "string" && all.some((v) => v.id === raw.active) ? raw.active : "default";
  const current = cleanCfg(raw?.current) ?? DEFAULT_CFG;
  return { active, current: { ...current, cols: migrateCols(current.cols, raw?.v) }, saved, v: VERSION };
}

let state: AllMusicState | null = null;
const listeners = new Set<() => void>();
const get = () => (state ??= load());

function commit(next: AllMusicState) {
  state = { ...next, v: VERSION };
  setPrefs({ allMusic: state });
  listeners.forEach((l) => l());
}

export function useAllMusicView(): AllMusicState {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), get);
}

export const allViews = (s: AllMusicState) => [...BUILTIN, ...s.saved];
export const activeView = (s: AllMusicState) => allViews(s).find((v) => v.id === s.active) ?? BUILTIN[0];

const sameCfg = (a: ViewConfig, b: ViewConfig, density: Density) =>
  a.cols.join() === b.cols.join() &&
  a.sort.key === b.sort.key &&
  a.sort.dir === b.sort.dir &&
  JSON.stringify(Object.entries(a.widths).sort()) === JSON.stringify(Object.entries(b.widths).sort()) &&
  (b.density === null || b.density === density);

export const isModified = (s: AllMusicState) => !sameCfg(s.current, activeView(s).cfg, getPrefs().density);

/** Change the current configuration (the active view then reads "modified"). */
export function updateCurrent(patch: Partial<ViewConfig>) {
  const s = get();
  commit({ ...s, current: { ...s.current, ...patch } });
}

export function applyView(id: string) {
  const s = get();
  const v = allViews(s).find((x) => x.id === id);
  if (!v) return;
  if (v.cfg.density) setPrefs({ density: v.cfg.density });
  commit({ ...s, active: id, current: { ...v.cfg, density: null } });
}

export function saveCurrentAs(name: string) {
  const s = get();
  const id = `u${Date.now().toString(36)}`;
  const cfg = { ...s.current, density: getPrefs().density };
  commit({ ...s, active: id, saved: [...s.saved, { id, name, cfg }] });
}

export function updateActive() {
  const s = get();
  if (BUILTIN.some((b) => b.id === s.active)) return;
  commit({ ...s, saved: s.saved.map((v) => (v.id === s.active ? { ...v, cfg: { ...s.current, density: getPrefs().density } } : v)) });
}

export function renameView(id: string, name: string) {
  const s = get();
  commit({ ...s, saved: s.saved.map((v) => (v.id === id ? { ...v, name } : v)) });
}

export function deleteView(id: string) {
  const s = get();
  commit({ ...s, active: s.active === id ? "default" : s.active, saved: s.saved.filter((v) => v.id !== id) });
}

export function resetColumns() {
  const s = get();
  commit({ ...s, current: { ...s.current, cols: DEFAULT_CFG.cols, widths: {} } });
}

/** The first rating's toast action (CR-08): adds the Rating column to the current Songs view. */
onShowRatingColumn(() => {
  const s = get();
  if (!s.current.cols.includes("rating")) commit({ ...s, current: { ...s.current, cols: [...s.current.cols, "rating"] } });
});
