// 1.3 CR-27 (N1) smart playlists: rules the backend checks against the library each time the results are shown.
// Nothing is stored but the rules, so the results follow scans, ratings, loves, removals and plays.
import { useEffect, useState, useSyncExternalStore } from "react";
import { library, usingRealLibrary } from "./client";
import { useFavVersion, useSmartVersion } from "./collections";
import { useRatingVersion } from "./rating";
import { act, pushInfoToast } from "./player";
import { num, t, type MessageKey } from "../i18n";
import type { SortKey, SortSpec } from "./types";

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
const tz = () => new Date().getTimezoneOffset();

export type Field = "genre" | "format" | "added" | "year" | "rating" | "loved" | "plays" | "lastPlayed" | "artist" | "length";
export type Op =
  | "is" | "isNot" | "hiRes" | "lossless" | "lossy" | "within" | "thisYear" | "between" | "decade"
  | "atLeast" | "atMost" | "unrated" | "yes" | "no" | "never" | "notWithin" | "longer" | "shorter";

export interface Rule {
  field: Field;
  op: Op;
  /** genre / artist id · year (decade: its first year) · days · stars · plays · minutes */
  value?: number;
  value2?: number;
  /** genre / artist: the name behind the id; the backend finds the rule's genre or artist by it */
  name?: string;
}

export interface SmartInfo {
  id: number;
  name: string;
  matchAny: boolean;
  rules: Rule[];
  /** chip names for genre and artist rules */
  labels: (string | null)[];
  sort: SortSpec;
  tracks: number;
  durationSec: number;
  mosaic: number[];
  createdAt: number;
  updatedAt: number;
  playedAt?: number;
  /** false in the names-only first pass: tracks, length and mosaic are not counted yet */
  counted: boolean;
}

export const smart = {
  list: () => invoke<SmartInfo[]>("smart_list", { tzMin: tz() }),
  names: () => invoke<SmartInfo[]>("smart_names"),
  detail: (id: number) => invoke<SmartInfo | null>("smart_detail", { id, tzMin: tz() }),
  count: (matchAny: boolean, rules: Rule[]) => invoke<{ tracks: number; durationSec: number }>("smart_count", { matchAny, rules, tzMin: tz() }),
  ids: (id: number) => invoke<number[]>("smart_track_ids", { id, tzMin: tz() }),
  setSort: (id: number, sort: SortSpec) => act(invoke<void>("smart_set_sort", { id, sort })),
  create: (name: string, matchAny: boolean, rules: Rule[]) => act(invoke<number>("smart_create", { name, matchAny, rules })),
  update: (id: number, name: string, matchAny: boolean, rules: Rule[]) => act(invoke<void>("smart_update", { id, name, matchAny, rules })),
  rename: (id: number, name: string) => act(invoke<void>("smart_rename", { id, name })),
  setDeleted: (id: number, deleted: boolean) => act(invoke<void>("smart_delete", { id, deleted })),
};

/** Delete with Undo, like playlists (removed for good at the next start). */
export async function deleteSmart(p: { id: number; name: string }) {
  await smart.setDeleted(p.id, true);
  pushInfoToast({ text: t("sm.deleted", { name: p.name }), ttl: 10_000, action: { label: t("toast.undo"), run: () => void smart.setDeleted(p.id, false) } });
}

/** Every smart playlist by name; follows edits and library changes (counts move with the library). */
/** 1.3-Q: one counted list for the whole app (sidebar, Playlists page, palette), kept until something its rules read
    changes. A page that mounts later reuses it; the first paint uses names only, the counts follow off the UI thread. */
let cached: { key: string; list: SmartInfo[] } | null = null;
let loading: { key: string; done: Promise<SmartInfo[]> } | null = null;

export function useSmartList(): SmartInfo[] {
  const version = useSmartVersion();
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [list, setList] = useState<SmartInfo[]>(() => cached?.list ?? []);
  const fresh = useRuleInputs(list.flatMap((s) => s.rules));
  const key = `${version}:${changed}:${fresh}`;
  useEffect(() => {
    if (!usingRealLibrary) return;
    if (cached?.key === key) {
      setList(cached.list);
      return;
    }
    let live = true;
    // nothing to show yet: names first, so the rows draw before any rule runs
    if (!cached) void client.ready.then(() => smart.names()).then((l) => live && !cached && setList(l));
    if (loading?.key !== key) {
      const done = client.ready.then(() => smart.list());
      loading = { key, done };
      void done.then((l) => {
        if (loading?.done === done) cached = { key, list: l };
      }, () => undefined);
    }
    void loading.done.then((l) => live && setList(l), () => undefined);
    return () => {
      live = false;
    };
  }, [client, key]);
  return list;
}

/** Changes when something the rules read changes outside a scan: a love (Loved rules) or a rating (Rating rules).
    Plays are left to the pages ("play-recorded"), so the sidebar doesn't recount on every play. */
export function useRuleInputs(rules: Rule[]): string {
  const fav = useFavVersion();
  const rate = useRatingVersion();
  return `${rules.some((r) => r.field === "loved") ? fav : 0}:${rules.some((r) => r.field === "rating") ? rate : 0}`;
}

/** Rules whose results move when a play is recorded (the page refreshes on "play-recorded" only then). */
export const usesPlays = (rules: Rule[]) => rules.some((r) => r.field === "plays" || r.field === "lastPlayed");

// ---------- the rule as words ----------

export const FIELDS: Field[] = ["genre", "artist", "format", "added", "year", "rating", "loved", "plays", "lastPlayed", "length"];

/** Operators per field, first = default. */
export const OPS: Record<Field, Op[]> = {
  genre: ["is", "isNot"],
  artist: ["is"],
  format: ["hiRes", "lossless", "lossy"],
  added: ["within", "thisYear"],
  year: ["is", "between", "decade"],
  rating: ["atLeast", "unrated"],
  loved: ["yes", "no"],
  plays: ["never", "atLeast", "atMost"],
  lastPlayed: ["within", "notWithin"],
  length: ["longer", "shorter"],
};

/** The value an operator needs: none, a number with a unit, two years, or a picked genre / artist. */
export type ValueKind = "none" | "days" | "year" | "years" | "decade" | "stars" | "plays" | "minutes" | "genre" | "artist";
export function valueKind(r: Pick<Rule, "field" | "op">): ValueKind {
  switch (r.field) {
    case "genre":
      return "genre";
    case "artist":
      return "artist";
    case "added":
      return r.op === "within" ? "days" : "none";
    case "lastPlayed":
      return "days";
    case "year":
      return r.op === "between" ? "years" : r.op === "decade" ? "decade" : "year";
    case "rating":
      return r.op === "atLeast" ? "stars" : "none";
    case "plays":
      return r.op === "never" ? "none" : "plays";
    case "length":
      return "minutes";
    default:
      return "none";
  }
}

/** A new rule's starting value for an operator. */
export function defaultValue(field: Field, op: Op): Pick<Rule, "value" | "value2"> {
  const y = new Date().getFullYear();
  switch (valueKind({ field, op })) {
    case "days":
      return { value: 30 };
    case "year":
      return { value: y };
    case "years":
      return { value: y - 10, value2: y };
    case "decade":
      return { value: Math.floor(y / 10) * 10 - 10 };
    case "stars":
      return { value: 4 };
    case "plays":
      return { value: 5 };
    case "minutes":
      return { value: 5 };
    default:
      return {};
  }
}

export const fieldLabel = (f: Field) => t(`sm.f.${f}` as MessageKey);
export const opLabel = (f: Field, o: Op) => t((f === "format" ? `sm.q.${o}` : `sm.op.${f}.${o}`) as MessageKey);

/** Chip parts: the condition in plain text, the value in bold ("Genre is · Ambient", "Added · this year"). */
export function chip(r: Rule, label: string | null): { lead: string; value: string } {
  const v = r.value ?? 0;
  switch (r.field) {
    case "genre":
      return { lead: t(r.op === "isNot" ? "sm.c.genreNot" : "sm.c.genre"), value: label ?? t("sm.c.gone") };
    case "artist":
      return { lead: t("sm.c.artist"), value: label ?? t("sm.c.gone") };
    case "format":
      return { lead: t("sm.c.format"), value: opLabel("format", r.op) };
    case "added":
      return { lead: t("sm.c.added"), value: r.op === "thisYear" ? t("sm.v.thisYear") : t("sm.v.within", { days: t("sm.days", { n: v }) }) };
    case "year":
      return r.op === "between"
        ? { lead: t("sm.c.yearBetween"), value: `${Math.min(v, r.value2 ?? v)}–${Math.max(v, r.value2 ?? v)}` }
        : r.op === "decade"
          ? { lead: t("sm.c.decade"), value: t("sm.v.decade", { y: v }) }
          : { lead: t("sm.c.year"), value: String(v) };
    case "rating":
      return { lead: t("sm.c.rating"), value: r.op === "unrated" ? t("sm.v.unrated") : t("sm.v.stars", { n: v }) };
    case "loved":
      return { lead: t("sm.c.loved"), value: t(r.op === "no" ? "sm.v.no" : "sm.v.yes") };
    case "plays":
      return { lead: t("sm.c.plays"), value: r.op === "never" ? t("sm.v.never") : t(r.op === "atMost" ? "sm.v.atMost" : "sm.v.atLeast", { n: num(v) }) };
    case "lastPlayed":
      return { lead: t(r.op === "notWithin" ? "sm.c.notPlayed" : "sm.c.lastPlayed"), value: t("sm.v.within", { days: t("sm.days", { n: v }) }) };
    case "length":
      return { lead: t("sm.c.length"), value: t(r.op === "shorter" ? "sm.v.shorter" : "sm.v.longer", { m: v }) };
  }
}

/** Results orders (the Sort menu); the first is the default for a new smart playlist. */
export const SORTS: { key: SortKey; dir: 1 | -1; label: MessageKey }[] = [
  { key: "added", dir: -1, label: "sm.sort.added" },
  { key: "title", dir: 1, label: "pl.sort.title" },
  { key: "artist", dir: 1, label: "pl.sort.artist" },
  { key: "album", dir: 1, label: "pl.sort.album" },
  { key: "year", dir: -1, label: "sm.sort.year" },
  { key: "plays", dir: -1, label: "sm.sort.plays" },
  { key: "lastPlayed", dir: -1, label: "sm.sort.lastPlayed" },
  { key: "rating", dir: -1, label: "sm.sort.rating" },
  { key: "duration", dir: -1, label: "sm.sort.length" },
];
