// Sidebar (XC-NavItem groups + library pane with Artists / Playlists / Sources) and the 56 px icon rail.
import { groupName } from "../pages/group/group-name";
import { openSettings } from "../settings/SettingsDialog";
import { beginDrag, onDrop } from "../ui/drag";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { PinInfo } from "../library/collections";
import { movePin, pinToTop, playPin, reorderPins, unpin, usePins, usePlayingPins } from "../library/pins";
import { player } from "../library/player";
import type { GroupMode } from "../library/actions";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { BoxArt } from "../ui/box";
import { PinFace, PinTile } from "./PinTile";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { t, type MessageKey, num } from "../i18n";
import { isUnavailable, pickAndAddFolder, regrantSource, removeSource, rescanSource, sourceName, useLibraryStatus, type SourceInfo } from "../library/status";
import { usingRealLibrary } from "../library/client";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { IconButton, PanelTabs } from "../ui/controls";
import { ArtistTree } from "./ArtistTree";
import { PlaylistsList } from "./PlaylistsList";
import { usePlaylists } from "../library/playlist-menu";
import { useSmartList } from "../library/smart";
import { navigate, PAGE_TITLES, useNav, type PageId } from "./nav";
import { navSection } from "./nav-section";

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
  const active = navSection(current.page) === page;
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

/** Pinned grid (1.2 CR-19 · P2): one fluid grid of tiles, no titles (name + kind in the tooltip and aria-label).
    Two rows unless Show all (header ⋯, remembered); more pins than fit: the last cell shows the next ones and expands in
    place (Show less goes back). Arrows move (by row ↑ ↓), Home / End, Enter opens, Space plays, Alt + arrow reorders, menu key or
    right-click: Play · Play next · Add to queue · Move to top · Unpin. Drag reorders (2 px accent bar). */
function Pinned() {
  const list = usePins();
  const { current } = useNav();
  const { pinsAll } = usePrefs();
  const playlists = usePlaylists();
  const smarts = useSmartList();
  const playing = usePlayingPins();
  const [open, setOpen] = useState(true);
  const [focus, setFocus] = useState(0);
  const [hot, setHot] = useState(-1);
  const [cols, setCols] = useState(3);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; i: number; opener: HTMLElement } | null>(null);
  const [more, setMore] = useState<{ at: MenuAnchor; opener: HTMLElement } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const want = useRef(-1);
  useEffect(() => {
    if (want.current < 0) return;
    gridRef.current?.querySelectorAll<HTMLElement>("[data-pin]")[want.current]?.focus();
    want.current = -1;
  });
  // columns as the grid lays them out (auto-fill), for "two rows" and ↑ ↓
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const count = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length));
    count();
    const ro = new ResizeObserver(count);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, list.length > 0]);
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
        void reorderPins(next);
      }),
    [],
  );
  const mosaics = new Map(playlists.map((pl) => [pl.id, pl.mosaic]));
  const smartMosaics = new Map(smarts.map((s) => [s.id, s.mosaic]));
  const mosaicOf = (p: PinInfo) => (p.kind === "playlist" ? mosaics.get(p.id) : p.kind === "smart" ? smartMosaics.get(p.id) : undefined);
  const openPin = (p: PinInfo) =>
    p.kind === "album"
      ? navigate("album", { albumId: p.id })
      : p.kind === "artist"
        ? navigate("artist", { artistId: p.id })
        : p.kind === "genre"
          ? navigate("genre", { genre: p.id, narrowName: p.name || undefined })
          : p.kind === "decade"
            ? navigate("decade", { decade: p.id })
            : p.kind === "smart"
              ? navigate("smart", { smartId: p.id })
              : navigate("playlist", { playlistId: p.id });
  const name = (p: PinInfo) => (p.kind === "genre" || p.kind === "decade" ? groupName(p.kind, p.id, p.name) : p.name);
  const label = (p: PinInfo) => `${name(p)} · ${t(`pin.kind.${p.kind}` as MessageKey)}`;
  const here = (p: PinInfo) =>
    (p.kind === "album" && current.page === "album" && current.albumId === p.id) ||
    (p.kind === "artist" && current.page === "artist" && current.artistId === p.id) ||
    (p.kind === "playlist" && current.page === "playlist" && current.playlistId === p.id) ||
    (p.kind === "smart" && current.page === "smart" && current.smartId === p.id) ||
    (p.kind === "genre" && current.page === "genre" && (current.genre ?? 0) === p.id) ||
    (p.kind === "decade" && current.page === "decade" && (current.decade ?? -1) === p.id);
  const isPlaying = (p: PinInfo) =>
    (p.kind === "album" && playing.album === p.id) || (p.kind === "artist" && playing.artist === p.id) || playing.ctx === `${p.kind}:${p.id}`;
  const play = (p: PinInfo, mode: GroupMode = "play") => void playPin(p, name(p), mode).catch(() => undefined);

  // two rows: the last cell shows the next pins when there are more than that (1.5 CR-59)
  const cap = cols * 2;
  const folded = !pinsAll && list.length > cap;
  const shown = folded ? list.slice(0, cap - 1) : list;
  const cells = shown.length + (folded ? 1 : 0);
  const fi = Math.min(focus, Math.max(0, cells - 1));
  const showAll = (on: boolean) => setPrefs({ pinsAll: on });
  /** the tile that shows the rest: focus stays on its place, now the first pin it was hiding */
  const expand = () => {
    want.current = shown.length;
    setFocus(shown.length);
    showAll(true);
  };

  const move = (i: number, dir: -1 | 1) => {
    want.current = i + dir;
    setFocus(i + dir);
    void movePin(list, i, dir);
  };
  const entries = (i: number): MenuEntry[] => {
    const off = !player.available;
    return [
      { id: "play", label: t("album.play"), icon: "play", disabled: off, onSelect: () => play(list[i]) },
      { id: "next", label: t("album.playNext"), icon: "pnext", disabled: off, onSelect: () => play(list[i], "next") },
      { id: "queue", label: t("album.addToQueue"), icon: "addq", disabled: off, onSelect: () => play(list[i], "queue") },
      { kind: "separator", id: "s" },
      { id: "top", label: t("pin.toTop"), disabled: i === 0, onSelect: () => ((want.current = 0), setFocus(0), void pinToTop(list, i)) },
      {
        id: "unpin",
        label: t("pin.unpin"),
        icon: "pin",
        // focus stays in the grid: the tile that takes this one's place, or the new last one
        onSelect: () => {
          const k = Math.min(i, list.length - 2);
          want.current = k;
          setFocus(Math.max(0, k));
          void unpin(list, i);
        },
      },
    ];
  };
  const go = (j: number) => {
    const k = Math.max(0, Math.min(cells - 1, j));
    setFocus(k);
    gridRef.current?.querySelectorAll<HTMLElement>("[data-pin]")[k]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = Number((e.currentTarget as HTMLElement).dataset.pin ?? -1);
    if (i < 0) return;
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    const isMore = i >= shown.length;
    if (e.altKey && !isMore && (e.key === fwd || e.key === "ArrowDown")) {
      if (i < list.length - 1) move(i, 1);
    } else if (e.altKey && !isMore && (e.key === back || e.key === "ArrowUp")) {
      if (i > 0) move(i, -1);
    } else if (e.key === fwd) go(i + 1);
    else if (e.key === back) go(i - 1);
    else if (e.key === "ArrowDown") go(i + cols < cells ? i + cols : i);
    else if (e.key === "ArrowUp") go(i - cols >= 0 ? i - cols : i);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(cells - 1);
    else if (e.key === "Enter" || (isMore && e.key === " ")) {
      if (isMore) expand();
      else openPin(list[i]);
    } else if (e.key === " ") play(list[i]);
    else if (!isMore && (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) {
      const el = e.currentTarget as HTMLElement;
      setCtx({ at: { rect: el.getBoundingClientRect(), align: "end" }, i, opener: el });
    } else return;
    e.preventDefault();
  };
  const lift = (p: PinInfo, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return {
      width: r.width,
      height: r.height,
      node: (
        <span className="pin-tile pin-lifted" data-kind={p.kind}>
          <BoxArt shape={p.kind === "artist" ? "circle" : "tile"} className="pin-face" active={false} label="">
            <PinFace pin={p} mosaic={mosaicOf(p)} />
          </BoxArt>
        </span>
      ),
    };
  };

  return (
    <div className="nav-group">
      <div className="nav-group-head">
        <h2 className="nav-caption t-caption">{t("pin.section")}</h2>
        {list.length ? <span className="nav-group-count t-tech">{num(list.length)}</span> : null}
        {list.length && open ? (
          <IconButton
            icon="more"
            label={t("pin.more")}
            size="xs"
            aria-haspopup="menu"
            onClick={(e) => setMore({ at: { rect: e.currentTarget.getBoundingClientRect(), align: "end" }, opener: e.currentTarget })}
          />
        ) : null}
        <IconButton
          icon={open ? "down" : "chev"}
          mirror={!open}
          label={t(open ? "pin.collapse" : "pin.expand")}
          size="xs"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        />
      </div>
      {!open ? null : list.length === 0 ? (
        <div className="pin-grid">
          <span className="pin-empty" aria-hidden>
            <Icon name="plus" size="md" />
          </span>
          <p className="pin-hint t-meta">{t("pin.emptyHint")}</p>
        </div>
      ) : (
        <div className="pin-grid" ref={gridRef} role="group" aria-label={t("pin.section")} data-drop-list="pins" data-drop-axis="x">
          {shown.map((p, i) => (
            <PinTile
              key={`${p.kind}-${p.id}`}
              pin={p}
              index={i}
              name={name(p)}
              label={label(p)}
              mosaic={mosaicOf(p)}
              playing={isPlaying(p)}
              current={here(p)}
              focusable={i === fi}
              hot={hot === i}
              onHot={(on) => setHot((h) => (on ? i : h === i ? -1 : h))}
              onOpen={() => openPin(p)}
              onPlay={() => play(p)}
              onKey={onKey}
              onFocusIn={() => setFocus(i)}
              onContext={(e) => {
                e.preventDefault();
                setFocus(i);
                setCtx({ at: { x: e.clientX, y: e.clientY }, i, opener: e.currentTarget });
              }}
              onPointerDown={(e) => {
                const el = e.currentTarget;
                beginDrag(e, () => ({ kind: "rows", list: "pins", positions: [i], label: name(p), preview: lift(p, el) }));
              }}
            />
          ))}
          {folded ? (
            <div
              className="pin-tile pin-more"
              role="button"
              data-pin={shown.length}
              tabIndex={fi === shown.length ? 0 : -1}
              aria-label={t("pin.showMore", { n: list.length - shown.length })}
              title={t("pin.showMore", { n: list.length - shown.length })}
              onKeyDown={onKey}
              onFocus={() => setFocus(shown.length)}
              onClick={expand}
            >
              {list.slice(shown.length, shown.length + 3).map((p) => (
                <span key={`${p.kind}-${p.id}`} className="pin-peek" data-kind={p.kind} aria-hidden>
                  <PinFace pin={p} mosaic={mosaicOf(p)} small />
                </span>
              ))}
              <span className="pin-peek-more" aria-hidden>
                <Icon name="down" size="sm" />
              </span>
            </div>
          ) : null}
        </div>
      )}
      {open && pinsAll && list.length > cap ? (
        <button
          type="button"
          className="pin-less t-label"
          onClick={() => {
            want.current = cap - 1; // focus goes to the tile that shows the rest
            setFocus(cap - 1);
            showAll(false);
          }}
        >
          {t("pin.showLess")}
          <Icon name="up" size="xs" />
        </button>
      ) : null}
      {ctx && list[ctx.i] ? <Menu entries={entries(ctx.i)} anchor={ctx.at} label={name(list[ctx.i])} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {more ? (
        <Menu
          entries={[
            { id: "all", label: t("pin.showAll"), checked: pinsAll, onSelect: () => showAll(true) },
            { id: "two", label: t("pin.showTwoRows"), checked: !pinsAll, onSelect: () => showAll(false) },
          ]}
          anchor={more.at}
          label={t("pin.more")}
          onClose={() => setMore(null)}
          returnFocus={more.opener}
        />
      ) : null}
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
  const lit = navSection(useNav().current.page);
  return (
    <nav className="rail" aria-label={t("nav.browse")}>
      <IconButton icon="pin" label={t("nav.showSidebar")} size="md" onClick={onOpenSidebar} />
      {BROWSE.map((b) => (
        <IconButton
          key={b.page}
          icon={b.icon}
          label={PAGE_TITLES[b.page]}
          size="md"
          className={lit === b.page ? "rail-active" : undefined}
          aria-current={lit === b.page ? "page" : undefined}
          onClick={() => navigate(b.page)}
        />
      ))}
      <div className="rail-spacer" />
      <IconButton icon="settings" label={t("tb.settings")} size="md" onClick={() => openSettings()} />
    </nav>
  );
}
