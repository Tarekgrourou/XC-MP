// Sidebar (XC-NavItem groups + library pane with Artists / Playlists / Sources) and the 56 px icon rail.
import { decadeMark, groupName } from "../pages/group/group-name";
import { openSettings } from "../settings/SettingsDialog";
import { beginDrag, onDrop } from "../ui/drag";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { pins, type PinInfo } from "../library/collections";
import { movePin, usePins } from "../library/pins";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { t, type MessageKey, num } from "../i18n";
import { AlbumArtLive } from "../pages/albums/AlbumArt";
import { monogram } from "../pages/artists/ArtistAvatar";
import { isUnavailable, pickAndAddFolder, regrantSource, removeSource, rescanSource, sourceName, useLibraryStatus, type SourceInfo } from "../library/status";
import { usingRealLibrary } from "../library/client";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { IconButton, PanelTabs } from "../ui/controls";
import { ArtistTree } from "./ArtistTree";
import { PlaylistsList } from "./PlaylistsList";
import { usePlaylists } from "../library/playlist-menu";
import { navigate, PAGE_TITLES, useNav, type PageId } from "./nav";

// CR-02: Home · Browse · Albums · Favorites. "Manage · Duplicates" stays out (1.1 scope); All Music and Artists
// live in Browse (Songs, Artists tabs).
const BROWSE: { page: PageId; icon: IconName }[] = [
  { page: "home", icon: "home" },
  { page: "browse", icon: "browse" },
  { page: "albums", icon: "albums" },
  { page: "favorites", icon: "heart" },
];

/** The 1.1 sprite draws a filled glyph for the current page (home-f, browse-f, albums-f, heart-f). */
const filled = (icon: IconName): IconName => (`${icon}-f` in FILLED ? (`${icon}-f` as IconName) : icon);
const FILLED: Record<string, true> = { "home-f": true, "browse-f": true, "albums-f": true, "heart-f": true };

function NavItem({ page, icon }: { page: PageId; icon: IconName }) {
  const { current } = useNav();
  const active = current.page === page;
  return (
    <button
      type="button"
      className="nav-item"
      aria-current={active ? "page" : undefined}
      onClick={() => navigate(page)}
    >
      <Icon name={active ? filled(icon) : icon} size="md" />
      <span className="nav-label t-body">{PAGE_TITLES[page]}</span>
    </button>
  );
}

/** Pinned (XC-NavItem pinned variant): album art · artist monogram · playlist icon. Hidden while empty.
    ↑ ↓ move focus, Alt ↑ / Alt ↓ reorder, menu key / right-click: Move up · Move down · Unpin. */
function Pinned() {
  const list = usePins();
  const { current } = useNav();
  const [open, setOpen] = useState(true);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; i: number; opener: HTMLElement } | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const want = useRef(-1);
  useEffect(() => {
    if (want.current < 0) return;
    groupRef.current?.querySelectorAll<HTMLElement>("[data-pin]")[want.current]?.focus();
    want.current = -1;
  });
  const listRef = useRef(list);
  listRef.current = list;
  useEffect(
    () =>
      onDrop("pins", (p, hit) => {
        const from = p.positions?.[0];
        const l = listRef.current;
        if (from === undefined || hit.index === undefined || hit.index === from || hit.index === from + 1) return;
        const next = l.slice();
        const [moved] = next.splice(from, 1);
        next.splice(hit.index > from ? hit.index - 1 : hit.index, 0, moved);
        void pins.reorder(next.map((x) => [x.kind, x.id] as [PinInfo["kind"], number]));
      }),
    [],
  );
  if (!list.length) return null;
  const openPin = (p: PinInfo) =>
    p.kind === "album"
      ? navigate("album", { albumId: p.id })
      : p.kind === "artist"
        ? navigate("artist", { artistId: p.id })
        : p.kind === "genre"
          ? navigate("genre", { genre: p.id, narrowName: p.name || undefined })
          : p.kind === "decade"
            ? navigate("decade", { decade: p.id })
            : navigate("playlist", { playlistId: p.id });
  const label = (p: PinInfo) => (p.kind === "genre" || p.kind === "decade" ? groupName(p.kind, p.id, p.name) : p.name);
  const here = (p: PinInfo) =>
    (p.kind === "album" && current.page === "album" && current.albumId === p.id) ||
    (p.kind === "artist" && current.page === "artist" && current.artistId === p.id) ||
    (p.kind === "playlist" && current.page === "playlist" && current.playlistId === p.id) ||
    (p.kind === "genre" && current.page === "genre" && (current.genre ?? 0) === p.id) ||
    (p.kind === "decade" && current.page === "decade" && (current.decade ?? -1) === p.id);
  const move = (i: number, dir: -1 | 1) => {
    want.current = i + dir;
    void movePin(list, i, dir);
  };
  const entries = (i: number): MenuEntry[] => [
    { id: "up", label: t("queue.moveUp"), shortcut: "Alt ↑", disabled: i === 0, onSelect: () => move(i, -1) },
    { id: "down", label: t("queue.moveDown"), shortcut: "Alt ↓", disabled: i === list.length - 1, onSelect: () => move(i, 1) },
    { kind: "separator", id: "s" },
    { id: "unpin", label: t("pin.off"), icon: "pin", onSelect: () => void pins.set(list[i].kind, list[i].id, false) },
  ];
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = Number((document.activeElement as HTMLElement | null)?.dataset.pin ?? -1);
    if (i < 0) return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) move(i, e.key === "ArrowUp" ? -1 : 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const j = Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      groupRef.current?.querySelectorAll<HTMLElement>("[data-pin]")[j]?.focus();
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const el = document.activeElement as HTMLElement;
      setCtx({ at: { rect: el.getBoundingClientRect(), align: "end" }, i, opener: el });
    } else return;
    e.preventDefault();
  };
  return (
    <div className="nav-group" ref={groupRef} onKeyDown={onKey} data-drop-list="pins">
      <div className="nav-group-head">
        <h2 className="nav-caption t-caption">{t("pin.section")}</h2>
        <span className="nav-group-count t-tech">{num(list.length)}</span>
        <IconButton
          icon={open ? "down" : "chev"}
          mirror={!open}
          label={t(open ? "pin.collapse" : "pin.expand")}
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        />
      </div>
      {open
        ? list.map((p, i) => (
            <button
              key={`${p.kind}-${p.id}`}
              type="button"
              className="nav-item"
              data-pin={i}
              data-drop-index={i}
              onPointerDown={(e) => beginDrag(e, () => ({ kind: "rows", list: "pins", positions: [i], label: label(p) }))}
              data-drop={p.kind === "playlist" ? `playlist:${p.id}` : undefined}
              aria-current={here(p) ? "page" : undefined}
              aria-label={`${label(p)} · ${t(`pin.kind.${p.kind}` as MessageKey)}`}
              onClick={() => openPin(p)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtx({ at: { x: e.clientX, y: e.clientY }, i, opener: e.currentTarget });
              }}
            >
              {p.kind === "artist" ? (
                <span className="pin-monogram t-badge" aria-hidden>{monogram(p.name)}</span>
              ) : p.kind === "album" ? (
                <span className="pin-art" aria-hidden>
                  <AlbumArtLive id={p.id} px={256} />
                </span>
              ) : p.kind === "genre" ? (
                <Icon name="tag" size="md" />
              ) : p.kind === "decade" ? (
                <span className="pin-monogram t-badge" aria-hidden>{decadeMark(p.id)}</span>
              ) : (
                <Icon name="playlists" size="md" />
              )}
              <span className="nav-label t-body meta" dir="auto">{label(p)}</span>
            </button>
          ))
        : null}
      {ctx && list[ctx.i] ? <Menu entries={entries(ctx.i)} anchor={ctx.at} label={label(list[ctx.i])} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </div>
  );
}

type LibTab = "artists" | "playlists" | "sources";

// The library pane tab can be opened from elsewhere (S-03 "Open Sources").
let libTab: LibTab = "artists";
const libTabListeners = new Set<() => void>();
const setLibTab = (t: LibTab) => {
  libTab = t;
  libTabListeners.forEach((l) => l());
};
export const showSourcesTab = () => setLibTab("sources");

const STATUS_KEY: Record<SourceInfo["status"], MessageKey> = { scanning: "src.status.scanning", ok: "src.status.ok", cant_read: "src.status.cantRead", offline: "src.status.offline", not_found: "src.status.notFound" };

/** `dropped` (rc2-3): the source of files dropped from outside every library folder. No folder, so no path,
    no Change location and no Locate: Rescan checks each file, Remove takes them all out of the library. */
function SourceRow({ s, dropped }: { s: SourceInfo; dropped?: boolean }) {
  const problem = !dropped && (s.status === "cant_read" || isUnavailable(s));
  const menu = useMenu();
  const name = dropped ? t("src.dropped") : sourceName(s.path);
  // A2: every source, whatever its state: Rescan · Change location… · Remove… (count confirm)
  const entries: MenuEntry[] = [
    { id: "rescan", label: t("src.rescan"), icon: "rescan", disabled: s.status === "scanning", onSelect: () => void rescanSource(s) },
    ...(dropped ? [] : [{ id: "move", label: t("src.changeLocation"), icon: "folder", onSelect: () => void regrantSource(s) } as MenuEntry]),
    { kind: "separator", id: "s" },
    { id: "remove", label: t("src.removeMenu"), destructive: true, onSelect: () => void removeSource(s) },
  ];
  return (
    <div className="source-row" data-problem={problem || undefined}>
      <Icon name={dropped ? "note" : s.status === "offline" ? "drive" : "folder"} size="md" />
      <div className="source-text">
        <span className="t-body source-name" dir="auto">{name}</span>
        {dropped ? <span className="t-meta source-path">{t("src.dropped.note")}</span> : <span className="t-meta source-path" dir="ltr">{s.path}</span>}
        <span className="t-meta source-status">
          <Icon name={problem || s.issue ? "warn" : s.status === "scanning" ? "rescan" : "check"} size="xs" />
          {t(STATUS_KEY[s.status])}
          {s.status !== "cant_read" ? ` · ${t("src.tracks", { n: s.tracks })}` : ""}
          {s.unsupported ? ` · ${t("src.skipped", { n: s.unsupported })}` : ""}
        </span>
        {s.status === "cant_read" ? <span className="t-meta source-issue">{t("src.permission")}</span> : null}
        {s.status === "not_found" ? <span className="t-meta source-issue">{t("src.notFound")}</span> : null}
        {s.status !== "cant_read" && s.issue ? <span className="t-meta source-issue">{t("src.unreadable", { n: parseInt(s.issue, 10) || 1 })}</span> : null}
        {problem ? (
          <span className="source-actions">
            <Button variant="secondary" onClick={() => void regrantSource(s)}>{t(isUnavailable(s) ? "missing.locate" : "src.grant")}</Button>
            <Button variant="ghost" onClick={() => void removeSource(s)}>{t("src.remove")}</Button>
          </span>
        ) : null}
      </div>
      {usingRealLibrary ? (
        <IconButton icon="more" size="sm" className="source-more" label={t("src.more", { name })} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget, "end")} />
      ) : null}
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={name} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </div>
  );
}

export function SourcesList() {
  const { sources, dropped } = useLibraryStatus();
  return (
    <div className="lib-list">
      {sources.map((s) => (
        <SourceRow key={s.id} s={s} />
      ))}
      {dropped ? <SourceRow s={dropped} dropped /> : null}
      {usingRealLibrary ? (
        <span className="source-add">
          <Button variant="secondary" icon="plus" onClick={() => void pickAndAddFolder()}>{t("src.addFolder")}</Button>
        </span>
      ) : null}
    </div>
  );
}

function LibraryPane() {
  const tab = useSyncExternalStore(
    (l) => (libTabListeners.add(l), () => libTabListeners.delete(l)),
    () => libTab,
  );
  const setTab = setLibTab;
  usePlaylists(); // keeps the "Add to playlist" menus current while any tab is shown
  return (
    <div className="lib-pane">
      <div className="lib-tabs">
        <PanelTabs<LibTab>
          label={t("nav.library")}
          idPrefix="lib"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "artists", label: t("nav.tab.artists"), icon: "user" },
            { value: "playlists", label: t("nav.tab.playlists"), icon: "playlists" },
            { value: "sources", label: t("nav.tab.sources"), icon: "drive" },
          ]}
        />
      </div>
      <div className="lib-body" role="tabpanel" id="lib-panel" aria-labelledby={`lib-tab-${tab}`}>
        {tab === "artists" ? <ArtistTree /> : null}
        {tab === "playlists" ? <PlaylistsList /> : null}
        {tab === "sources" ? <SourcesList /> : null}
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <>
      <nav className="sb-nav" aria-label={t("nav.browse")}>
        <div className="nav-group">
          <h2 className="nav-caption t-caption">{t("nav.browse")}</h2>
          {BROWSE.map((b) => (
            <NavItem key={b.page} {...b} />
          ))}
        </div>
        <Pinned />
      </nav>
      <LibraryPane />
    </>
  );
}

/** < 1100: 56 px icon rail; the full sidebar opens as an overlay. */
export function Rail({ onOpenSidebar }: { onOpenSidebar: () => void }) {
  const { current } = useNav();
  return (
    <nav className="rail" aria-label={t("nav.browse")}>
      <IconButton icon="pin" label={t("nav.showSidebar")} size="md" onClick={onOpenSidebar} />
      {BROWSE.map((b) => (
        <IconButton
          key={b.page}
          icon={b.icon}
          label={PAGE_TITLES[b.page]}
          size="md"
          className={current.page === b.page ? "rail-active" : undefined}
          aria-current={current.page === b.page ? "page" : undefined}
          onClick={() => navigate(b.page)}
        />
      ))}
      <div className="rail-spacer" />
      <IconButton icon="settings" label={t("tb.settings")} size="md" onClick={() => openSettings()} />
    </nav>
  );
}
