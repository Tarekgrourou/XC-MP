// 1.3 list pages (CR-29): Most played (N4) and Recently added (N5). Rust counts and groups; this file only asks.
import { useEffect, useState } from "react";
import type { AlbumRow } from "./albums";
import type { ArtistRow } from "./artists";
import type { HabitsPeriod } from "./collections";
import type { TrackRow } from "./types";

const invoke = <T>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
const tzMin = () => new Date().getTimezoneOffset();

export interface MostPlayed {
  ms: number;
  from?: number;
  tracks: (TrackRow & { playsIn: number })[];
  albums: (AlbumRow & { playsIn: number })[];
  artists: (ArtistRow & { playsIn: number })[];
}
export interface RecentlyAdded {
  ms: number;
  /** [track id, date] newest first */
  today: [number, number][];
  week: [number, number][];
  earlier: [number, number][];
  albums: number;
  /** one scan date for the whole library: the dates are file dates */
  fileDate: boolean;
}
/** Most played's periods: All time · This year (since 1 January) · 30 days */
export type MostPlayedPeriod = Extract<HabitsPeriod, "all" | "year" | "days30">;

export const lists = {
  mostPlayed: (period: MostPlayedPeriod) => invoke<MostPlayed>("most_played", { period, tzMin: tzMin() }),
  recentlyAdded: () => invoke<RecentlyAdded>("recently_added", { tzMin: tzMin() }),
};

/** Counts every play the player records (the `play-recorded` event): pages that show plays refresh on it. */
let plays = 0;
const listeners = new Set<() => void>();
let wired = false;
function wire() {
  if (wired || !("__TAURI_INTERNALS__" in window)) return;
  wired = true;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen("play-recorded", () => {
      plays++;
      listeners.forEach((l) => l());
    }),
  );
}
export function usePlayRecorded(): number {
  const [n, setN] = useState(plays);
  useEffect(() => {
    wire();
    const l = () => setN(plays);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return n;
}
