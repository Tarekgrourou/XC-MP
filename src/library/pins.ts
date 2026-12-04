// Sidebar pins (5D part 5): albums, artists and playlists the user keeps at hand. Order is the user's.
import { useEffect, useState } from "react";
import { pins, usePinsVersion, usePlaylistsVersion, type PinInfo } from "./collections";
import { usingRealLibrary } from "./client";
import { t } from "../i18n";
import type { MenuEntry } from "../ui/Menu";

let cache: PinInfo[] = [];

/** The Pinned section, kept current (pins change, a pinned playlist is renamed or deleted). */
export function usePins(): PinInfo[] {
  const version = usePinsVersion();
  const pl = usePlaylistsVersion();
  const [list, setList] = useState(cache);
  useEffect(() => {
    if (!usingRealLibrary) return;
    let live = true;
    void pins.list().then((l) => {
      cache = l;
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
  cache = next;
  return pins.reorder(next.map((p) => [p.kind, p.id] as [PinInfo["kind"], number]));
}
