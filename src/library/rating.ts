// Track rating (1.1 CR-08, G2 06): 1–5 stars, 0 = unrated, in the app database only (never file tags).
// Like favorites: a small override map so every cached row shows a change at once; the backend's
// "collections-changed" / "ratings" event confirms. Toasts: multi-selection "Rated 5 tracks · Undo"; the first
// rating ever "Rated 4 · Show Rating column".
import { useSyncExternalStore } from "react";
import { usingRealLibrary } from "./client";
import { act, pushInfoToast } from "./player";
import { t } from "../i18n";
import { getPrefs, setPrefs } from "../prefs/prefs";

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

export interface RatingPrev {
  id: number;
  rating: number;
  ratedAt?: number;
}

const over = new Map<number, number>();
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};

let started = false;
function start() {
  if (started || !usingRealLibrary) return;
  started = true;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<{ what: string; detail: { ids?: number[]; ratings?: number[] } | null }>("collections-changed", (e) => {
      const { what, detail } = e.payload;
      if (what === "all") {
        over.clear(); // a restore can rate a track cleared earlier this session
        return emit();
      }
      if (what !== "ratings" || !detail?.ids || !detail.ratings) return;
      detail.ids.forEach((id, i) => over.set(id, detail.ratings![i]));
      emit();
    }),
  );
}

const subscribe = (l: () => void) => {
  start();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Current rating: the latest change this session, else what the row says. */
export const ratingOf = (id: number, base: number | undefined) => over.get(id) ?? base ?? 0;

/** Re-renders when any rating changes; returns one track's current rating. */
export function useRating(id: number, base: number | undefined): number {
  useSyncExternalStore(subscribe, () => version);
  return ratingOf(id, base);
}

/** Re-renders on any rating change (lists that read `ratingOf` per row). */
export const useRatingVersion = () => useSyncExternalStore(subscribe, () => version);

/** Listeners for the "Show Rating column" toast action (the Songs table adds its column). */
const showColumn = new Set<() => void>();
export function onShowRatingColumn(f: () => void) {
  showColumn.add(f);
  return () => {
    showColumn.delete(f);
  };
}

/** Undo for a rating change (also the Loved & rated removal toast). */
export const restoreRatings = (prev: RatingPrev[]) => (usingRealLibrary ? act(invoke("rating_restore", { prev })) : Promise.resolve());

/**
 * Sets the rating of `ids` (0 clears). Returns the previous values (null when nothing was sent). `toast`: false
 * when the caller shows its own (Favorites › Loved & rated removal).
 */
export async function setRating(ids: number[], rating: number, toast = true): Promise<RatingPrev[] | null> {
  if (!ids.length) return null;
  const before = ids.map((id) => over.get(id));
  ids.forEach((id) => over.set(id, rating));
  emit(); // at once; the backend event confirms
  if (!usingRealLibrary) return null;
  let prev: RatingPrev[];
  try {
    prev = await act(invoke<RatingPrev[]>("rating_set", { ids, rating }));
  } catch {
    ids.forEach((id, i) => (before[i] === undefined ? over.delete(id) : over.set(id, before[i]!)));
    emit();
    return null;
  }
  if (!toast) return prev;
  if (rating > 0 && !getPrefs().ratingTipSeen) {
    setPrefs({ ratingTipSeen: true });
    pushInfoToast({
      text: ids.length > 1 ? t("rating.toast.many", { n: ids.length }) : t("rating.toast.one", { n: rating }),
      action: { label: t("rating.toast.showColumn"), run: () => showColumn.forEach((f) => f()) },
      ttl: 8000,
    });
  } else if (ids.length > 1) {
    pushInfoToast({
      text: t(rating > 0 ? "rating.toast.many" : "rating.toast.cleared", { n: ids.length }),
      action: { label: t("toast.undo"), run: () => void restoreRatings(prev) },
    });
  }
  return prev;
}

/** Keys 1–5 set, 0 clears (G2 06 Keyboard). Null for any other key or with a modifier. */
export function ratingKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): number | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return null;
  const n = "012345".indexOf(e.key);
  return n < 0 ? null : n;
}

/** Sets `n` on the targets whose current rating differs (the same key again changes nothing; 0 clears). */
export function rateTargets(n: number, targets: { id: number; rating?: number }[]) {
  const ids = targets.filter((x) => ratingOf(x.id, x.rating) !== n).map((x) => x.id);
  if (ids.length) void setRating(ids, n);
}

/** Keys on a track list: true when the key was a rating key (the caller prevents the default). */
export function rateFromKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, targets: { id: number; rating?: number }[]): boolean {
  const n = ratingKey(e);
  if (n === null) return false;
  if (targets.length) rateTargets(n, targets);
  return true;
}
