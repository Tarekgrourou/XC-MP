// Sidebar library pane → Playlists: "New playlist…" and every playlist by name (XC-NavItem, playlist variant).
// Virtualized (lists over 80 rows never render as plain DOM); ↑ ↓ Home End move, Enter opens, Shift F10 / menu key
// opens the context menu. Folders are not in v1 (decided 2026-12-02).
import { pinMenuEntry } from "../library/pins";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { actions } from "../library/actions";
import { player } from "../library/player";
import { deletePlaylist, newPlaylistWith, usePlaylists } from "../library/playlist-menu";
import type { PlaylistInfo } from "../library/collections";
import { usePrefs } from "../prefs/prefs";
import { list as joinList, num, t } from "../i18n";
import { Icon } from "../ui/Icon";
import { Button } from "../ui/controls";
import { Menu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { createRangeStore, useQuietVirtualizer } from "../ui/quiet-virtual";
import { navigate, useNav } from "./nav";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export function playlistMenu(p: PlaylistInfo): MenuEntry[] {
  const off = !player.available || p.tracks === 0;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("playlist", p.id, p.name, mode);
  return [
    { id: "play", label: t("album.play"), icon: "play", disabled: off, onSelect: () => play("play") },
    { id: "shuffle", label: t("album.shuffle"), icon: "shuffle", disabled: off, onSelect: () => play("shuffle") },
    { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: off, onSelect: () => play("next") },
    { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: off, onSelect: () => play("queue") },
    { kind: "separator", id: "s1" },
    { id: "rename", label: t("pl.rename"), icon: "edit", onSelect: () => navigate("playlist", { playlistId: p.id, rename: true }) },
    pinMenuEntry("playlist", p.id),
    { kind: "separator", id: "s2" },
    { id: "delete", label: t("pl.delete"), icon: "close", destructive: true, onSelect: () => void deletePlaylist(p) },
  ];
}

export function PlaylistsList() {
  const list = usePlaylists();
  const { current } = useNav();
  const { density } = usePrefs();
  const [focus, setFocus] = useState(0);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; p: PlaylistInfo; opener: HTMLElement } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(-1);

  const rowH = useMemo(() => cssPx("--row-sidebar"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranges = useMemo(() => createRangeStore(8), []);
  const virtualizer = useQuietVirtualizer({ count: list.length, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 10, scrollMargin: 0 }, (v) => {
    const vi = v.getVirtualItems();
    ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
  });
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-pl-index="${pendingFocus.current}"]`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });

  const move = (i: number) => {
    const j = Math.max(0, Math.min(list.length - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
    pendingFocus.current = j;
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const p = list[focus];
    if (e.key === "ArrowDown") move(focus + 1);
    else if (e.key === "ArrowUp") move(focus - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && p) {
      const el = scrollRef.current?.querySelector<HTMLElement>(`[data-pl-index="${focus}"]`);
      if (el) setCtx({ at: { rect: el.getBoundingClientRect(), align: "end" }, p, opener: el });
    } else return;
    e.preventDefault();
  };
  const create = async () => {
    const id = await newPlaylistWith([]);
    navigate("playlist", { playlistId: id, rename: true });
  };

  const from = Math.max(0, r.from);
  const to = Math.min(list.length - 1, r.to);
  const rows = [];
  for (let i = from; i <= to; i++) {
    const p = list[i];
    const here = current.page === "playlist" && current.playlistId === p.id;
    rows.push(
      <button
        key={p.id}
        type="button"
        className="nav-item tree-vrow"
        style={{ translate: `0 ${i * rowH}px` }}
        data-pl-index={i}
        data-drop={`playlist:${p.id}`}
        tabIndex={i === Math.min(focus, list.length - 1) ? 0 : -1}
        aria-current={here ? "page" : undefined}
        aria-label={joinList([p.name, t("pl.count", { n: p.tracks })])}
        onFocus={() => setFocus(i)}
        onClick={() => navigate("playlist", { playlistId: p.id })}
        onContextMenu={(e) => {
          e.preventDefault();
          setFocus(i);
          setCtx({ at: { x: e.clientX, y: e.clientY }, p, opener: e.currentTarget });
        }}
      >
        <Icon name="playlists" size="md" />
        <span className="nav-label t-body meta" dir="auto">{p.name}</span>
        <span className="tree-count t-tech">{num(p.tracks)}</span>
      </button>,
    );
  }
  return (
    <div className="pl-side">
      <div className="pl-side-new">
        <Button variant="ghost" icon="plus" disabled={!actions.available} onClick={() => void create()}>
          {t("pl.new")}
        </Button>
      </div>
      {/* CR-06: the Playlists page */}
      <button type="button" className="nav-item pl-side-all" aria-current={current.page === "playlists" ? "page" : undefined} onClick={() => navigate("playlists")}>
        <Icon name="playlists" size="md" />
        <span className="nav-label t-body">{t("tree.allPlaylists")}</span>
        <span className="tree-count t-tech">{num(list.length)}</span>
      </button>
      <div ref={scrollRef} className="lib-tree pl-side-list" onKeyDown={onKey}>
        <div className="tree-body" style={{ blockSize: virtualizer.getTotalSize() }}>
          {rows}
        </div>
      </div>
      {ctx ? <Menu entries={playlistMenu(ctx.p)} anchor={ctx.at} label={ctx.p.name} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </div>
  );
}
