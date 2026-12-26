// Sidebar pins (5D part 5): albums, artists and playlists the user keeps at hand. Order is the user's.
import { useEffect, useState } from "react";
import { pins, usePinsVersion, usePlaylistsVersion, type PinInfo } from "./collections";
import { usingRealLibrary } from "./client";
import { t } from "../i18n";
import type { MenuEntry } from "../ui/Menu";
import { actions, type GroupMode } from "./actions";
import { getPlayerState, usePlaying, useQueue } from "./player";
import { mockPins } from "../mock/pins";
import { latest } from "./latest";

let cache: PinInfo[] = usingRealLibrary || !import.meta.env.DEV ? [] : mockPins();

const newest = latest();
const local = new Set<(l: PinInfo[]) => void>();

const show = (l: PinInfo[]) => {
  cache = l;
  local.forEach((f) => f(l));
};
/** Shown at once, then saved; not saved (the toast says so): the list as it was comes back. */
const change = (next: PinInfo[], save: () => Promise<void>) => {
  const before = cache;
  show(next);
  if (!usingRealLibrary) return;
  return save().catch((e) => {
    if (cache === next) show(before);
    throw e;
  });
};

/** New pin order. The mock library only keeps it in memory. */
export const reorderPins = (next: PinInfo[]) => change(next, () => pins.reorder(next.map((p) => [p.kind, p.id] as [PinInfo["kind"], number])));

/** The Pinned section, kept current (pins change, a pinned playlist is renamed or deleted). */
export function usePins(): PinInfo[] {
  const version = usePinsVersion();
  const pl = usePlaylistsVersion();
  const [list, setList] = useState(cache);
  useEffect(() => {
    local.add(setList);
    return () => void local.delete(setList);
  }, []);
  useEffect(() => {
    if (!usingRealLibrary) return;
    let live = true;
    void newest(pins.list(), (l) => {
      cache = l;
      local.forEach((f) => f(l));
      if (live) setList(l);
    });
    return () => {
      live = false;
    };
  }, [version, pl]);
  return list;
}

export const isPinned = (list: PinInfo[], kind: PinInfo["kind"], id: number) => list.some((p) => p.kind === kind && p.id === id);

/** "Pin to sidebar" / "Unpin" for album, artist and playlist menus (uses the last loaded list). */
export function pinMenuEntry(kind: PinInfo["kind"], id: number): MenuEntry {
  const on = isPinned(cache, kind, id);
  return { id: "pin", label: t(on ? "pin.off" : "pin.on"), icon: "pin", disabled: !usingRealLibrary, onSelect: () => void pins.set(kind, id, !on) };
}

/** Moves pin `i` one step (Alt ↑ / Alt ↓ in the Pinned section). */
export function movePin(list: PinInfo[], i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  const next = list.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return reorderPins(next);
}

/** Unpins `list[i]` (the mock library only drops it from memory). */
export function unpin(list: PinInfo[], i: number) {
  const p = list[i];
  if (!p) return;
  // shown at once: focus can move to the next tile
  return change(list.filter((_, j) => j !== i), () => pins.set(p.kind, p.id, false));
}

/** Moves pin `i` to the top (pin menu › Move to top, 1.2 CR-19). */
export function pinToTop(list: PinInfo[], i: number) {
  if (i <= 0 || i >= list.length) return;
  return reorderPins([list[i], ...list.slice(0, i), ...list.slice(i + 1)]);
}

// ---------- what a pin plays, and which pin is playing ----------
// The queue only reports its context by name, so a playlist / genre / decade pin counts as playing while the
// context started from that pin is still the queue's context. Albums and artists follow the playing track.
let fromPin: { kind: PinInfo["kind"]; id: number; name: string } | null = null;

/** Play / Play next / Add to queue for a pin (Rust builds the queue: player_play_group). */
export function playPin(p: PinInfo, name: string, mode: GroupMode) {
  if (mode === "play") fromPin = { kind: p.kind, id: p.id, name };
  return actions.playGroup(p.kind, p.id, name, mode);
}

/** "kind:id" of the playing pin's item for album / artist, plus the context pin; "" while stopped. */
export function usePlayingPins(): { album: number; artist: number; ctx: string; paused: boolean } {
  const { id, state } = usePlaying();
  const q = useQueue();
  const track = getPlayerState().track;
  if (!id || state === "stopped") return { album: -1, artist: -1, ctx: "", paused: false };
  const ctx = fromPin && q?.contextName === fromPin.name ? `${fromPin.kind}:${fromPin.id}` : "";
  return { album: track?.albumId ?? -1, artist: track?.artistId ?? -1, ctx, paused: state === "paused" };
}
