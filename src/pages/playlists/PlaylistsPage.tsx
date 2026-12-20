// Playlists (CR-06): every playlist as a tile. Cover: 2 × 2 of the first 4 different albums, else the first
// cover, else the playlist icon. Name (pin mark when pinned) · tracks · length · last played. Sort: Last played
// (default), Name, Date created. Filter (Ctrl F), New playlist. Tiles are virtualized by row (lists over 80).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { actions } from "../../library/actions";
import type { PlaylistInfo } from "../../library/collections";
import { isPinned, usePins } from "../../library/pins";
import { newPlaylistWith, usePlaylists } from "../../library/playlist-menu";
import { useSmartList } from "../../library/smart";
import { smartMenu } from "../../shell/PlaylistsList";
import { SmartRuleEditor } from "./SmartRuleEditor";
import { player } from "../../library/player";
import { t, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs, type Prefs } from "../../prefs/prefs";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { playlistMenu } from "../../shell/PlaylistsList";
import { Icon } from "../../ui/Icon";
import { Button } from "../../ui/controls";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, useScrollMargin, useRemeasure } from "../../ui/quiet-virtual";
import { ToolButton } from "../TableControls";
import { BarFilter, CommandBar, PageHeader } from "../../ui/CommandBar";
import { AlbumArt, lengthParts } from "../albums/AlbumArt";
import { useArtVersion } from "../../library/albums";
import { relative } from "../home/HomePage";
import "../all-music.css";
import "./playlists.css";
import { BoxArt, BoxText, useBox } from "../../ui/box";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const isRtl = () => document.documentElement.dir === "rtl";
type SortKey = Prefs["playlistsSort"];
const SORTS: { key: SortKey; label: MessageKey }[] = [
  { key: "lastPlayed", label: "playlists.sort.lastPlayed" },
  { key: "name", label: "playlists.sort.name" },
  { key: "created", label: "playlists.sort.created" },
];
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const byName = (a: PlaylistInfo, b: PlaylistInfo) => collator.compare(a.name, b.name);

export function sortPlaylists<T extends PlaylistInfo>(list: T[], key: SortKey) {
  const out = [...list];
  if (key === "name") out.sort(byName);
  else if (key === "created") out.sort((a, b) => b.createdAt - a.createdAt || byName(a, b));
  else out.sort((a, b) => (b.playedAt ?? -1) - (a.playedAt ?? -1) || b.updatedAt - a.updatedAt || byName(a, b));
  return out;
}

/** a playlist tile, or a smart playlist's (1.3 CR-27: same facts, its own page, menu and pin kind) */
type Entry = PlaylistInfo & { smart?: boolean };

export function PlaylistsPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: React.RefObject<HTMLElement | null> }) {
  const plain = usePlaylists();
  const smarts = useSmartList();
  const all = useMemo<Entry[]>(
    () => [...plain, ...smarts.map((x): Entry => ({ id: x.id, name: x.name, tracks: x.tracks, durationSec: x.durationSec, missing: 0, createdAt: x.createdAt, updatedAt: x.updatedAt, playedAt: x.playedAt, mosaic: x.mosaic, smart: true }))],
    [plain, smarts],
  );
  const [editor, setEditor] = useState(false);
  const pins = usePins();
  const prefs = usePrefs();
  const artVersion = useArtVersion();
  const [filter, setFilter] = useState("");
  const filterRef = useRef<HTMLInputElement>(null);
  const q = filter.trim().toLocaleLowerCase();
  const list = useMemo(() => sortPlaylists(q ? all.filter((p) => p.name.toLocaleLowerCase().includes(q)) : all, prefs.playlistsSort), [all, q, prefs.playlistsSort]);
  const totalTracks = useMemo(() => all.reduce((n, p) => n + p.tracks, 0), [all]);
  const now = Date.now();

  // Ctrl F: the filter
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && filterRef.current) {
        e.preventDefault();
        filterRef.current.focus();
        filterRef.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------- layout: tiles across like the Albums grid's default ----------
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { cols, rowH } = useMemo(() => {
    const gap = cssPx("--space-300");
    const c = Math.max(1, Math.min(7, Math.floor((width + gap) / (cssPx("--album-card-min") + gap))));
    const w = width ? (width - gap * (c - 1)) / c : cssPx("--album-card-min");
    const text = cssPx("--space-150") + cssPx("--type-label-line") + 2 * (cssPx("--space-050") + cssPx("--type-meta-line"));
    return { cols: c, rowH: w + text + cssPx("--space-400") };
  }, [width]);
  const rows = Math.ceil(list.length / cols);
  const scrollMargin = useScrollMargin(gridRef, scrollRef, [list.length > 0, cols]);
  const ranges = useMemo(() => createRangeStore(1), []);
  const restored = useRef(false);
  const virtualizer = useQuietVirtualizer(
    { count: rows, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 2, scrollMargin, getItemKey: (i) => `p${i}` },
    (v) => {
      const vi = v.getVirtualItems();
      ranges.set(vi[0]?.index ?? 0, vi[vi.length - 1]?.index ?? -1, v.options.count);
      if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
    },
  );
  useRemeasure(virtualizer, [rowH, cols, virtualizer]);
  useSyncExternalStore(ranges.subscribe, ranges.get);
  useLayoutEffect(() => {
    if (restored.current || !width || !scrollRef.current || !all.length) return;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
    restored.current = true;
  });

  // ---------- interaction ----------
  const [focus, setFocus] = useState(0);
  const pendingFocus = useRef(-1);
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-pl-index="${pendingFocus.current}"]`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });
  const move = (i: number) => {
    const j = Math.max(0, Math.min(list.length - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(Math.floor(j / cols), { align: "auto" });
    pendingFocus.current = j;
  };
  const [ctx, setCtx] = useState<{ at: MenuAnchor; p: Entry; opener: HTMLElement } | null>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const p = list[focus];
    const fwd = isRtl() ? "ArrowLeft" : "ArrowRight";
    const back = isRtl() ? "ArrowRight" : "ArrowLeft";
    if (e.key === fwd) move(focus + 1);
    else if (e.key === back) move(focus - 1);
    else if (e.key === "ArrowDown") move(focus + cols);
    else if (e.key === "ArrowUp") move(focus - cols);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
    else if (e.key === "Enter" && p) openEntry(p);
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && p) {
      const el = e.target as HTMLElement;
      setCtx({ at: { rect: el.getBoundingClientRect(), align: "start" }, p, opener: el });
    } else return;
    e.preventDefault();
  };
  const create = async () => {
    const id = await newPlaylistWith([]);
    navigate("playlist", { playlistId: id, rename: true });
  };
  const sortMenu = useMenu();
  const sortEntries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("playlists.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: prefs.playlistsSort === s.key, onSelect: () => setPrefs({ playlistsSort: s.key }) })),
  ];

  const tiles = [];
  for (const v of virtualizer.getVirtualItems()) {
    const first = v.index * cols;
    tiles.push(
      <div key={v.key} className="pls-row" role="row" style={{ transform: `translateY(${v.start - scrollMargin}px)`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {list.slice(first, first + cols).map((p, c) => (
          <Tile
            key={`${p.smart ? "s" : "p"}${p.id}`}
            p={p}
            index={first + c}
            focused={focus === first + c}
            pinned={isPinned(pins, p.smart ? "smart" : "playlist", p.id)}
            now={now}
            artVersion={artVersion}
            onFocus={() => setFocus(first + c)}
            onCtx={(at, opener) => setCtx({ at, p, opener })}
          />
        ))}
      </div>,
    );
  }

  return (
    <div className="page pls-page">
      <PageHeader
        title={t("playlists.title")}
        meta={all.length ? [t("playlists.meta", { n: all.length }), t("pl.count", { n: totalTracks })].join(" · ") : null}
        actions={
          <>
            <Button variant="secondary" icon="filter" disabled={!actions.available} onClick={() => setEditor(true)}>
              {t("sm.ed.newTitle")}
            </Button>
            <Button variant="primary" icon="plus" disabled={!actions.available} onClick={() => void create()}>
              {t("playlists.new")}
            </Button>
          </>
        }
      />
      <CommandBar
        label={t("playlists.title")}
        fitKey={document.documentElement.lang}
        filter={<BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t("playlists.filter")} />}
        count={filter.trim() && all.length ? <span data-filtered aria-live="polite">{t("allMusic.count.filtered", { shown: list.length, total: all.length })}</span> : null}
        sort={
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
            <span className="tm-tbtn-key">{t("sort.button")}</span>
            <span className="tm-tbtn-val">{t(SORTS.find((s) => s.key === prefs.playlistsSort)!.label)}</span>
          </ToolButton>
        }
      />
      {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("playlists.sort.heading")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      {!all.length ? (
        <div className="al-empty">
          <p className="t-heading">{t("playlists.none.title")}</p>
          <p className="t-body tl-muted">{t("playlists.none.body")}</p>
        </div>
      ) : !list.length ? (
        <div className="al-empty">
          <p className="t-body tl-muted">{t("playlists.noMatch", { q: filter.trim() })}</p>
        </div>
      ) : null}
      <div ref={gridRef} className="pls-grid" role="grid" aria-label={t("playlists.grid.label")} aria-rowcount={rows} aria-colcount={cols} onKeyDown={onKey} style={{ blockSize: virtualizer.getTotalSize() }}>
        {tiles}
      </div>
      {ctx ? <Menu entries={ctx.p.smart ? smartMenu(smarts.find((x) => x.id === ctx.p.id)!) : playlistMenu(ctx.p)} anchor={ctx.at} label={ctx.p.name} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {editor ? <SmartRuleEditor onClose={() => setEditor(false)} /> : null}
    </div>
  );
}

const openEntry = (p: Entry) => (p.smart ? navigate("smart", { smartId: p.id }) : navigate("playlist", { playlistId: p.id }));

function Tile({ p, index, focused, pinned, now, artVersion, onFocus, onCtx }: {
  p: Entry;
  index: number;
  focused: boolean;
  pinned: boolean;
  now: number;
  artVersion: number;
  onFocus: () => void;
  onCtx: (at: MenuAnchor, opener: HTMLElement) => void;
}) {
  const [hot, setHot] = useState(false);
  const mosaic = p.mosaic ?? [];
  const { h, m } = lengthParts(p.durationSec);
  const facts = p.tracks ? [t("pl.count", { n: p.tracks }), h ? t("length.hmin", { h, m }) : t("length.min", { m })].join(" · ") : null;
  const when = p.tracks === 0 ? [t("playlists.emptyList"), t("playlists.created", { when: relative(p.createdAt, now) })].join(" · ") : p.playedAt ? t("playlists.played", { when: relative(p.playedAt, now) }) : t("playlists.never");
  const off = !player.available || p.tracks === 0;
  const box = useBox("playlist", { open: () => openEntry(p) });
  return (
    <div
      className="pls-tile"
      role="gridcell"
      tabIndex={focused ? 0 : -1}
      data-pl-index={index}
      aria-label={[p.name, facts ?? t("playlists.emptyList"), when].join(", ")}
      onFocus={onFocus}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      {...box.root}
      onContextMenu={(e) => {
        e.preventDefault();
        onCtx({ x: e.clientX, y: e.clientY }, e.currentTarget);
      }}
    >
      <BoxArt shape="tile" className="pls-cover" active={hot} playable={!off} play={() => void actions.playGroup(p.smart ? "smart" : "playlist", p.id, p.name, "play")} label={t("row.play", { title: p.name })}>
        <span className="pls-mosaic" data-kind={mosaic.length >= 4 ? "mosaic" : mosaic.length ? "single" : "icon"}>
        {mosaic.length >= 4 ? (
          mosaic.slice(0, 4).map((a) => <AlbumArt key={a} id={a} px={256} version={artVersion} />)
        ) : mosaic.length ? (
          <AlbumArt id={mosaic[0]} px={256} version={artVersion} />
        ) : (
          <Icon name={p.smart ? "filter" : "playlists"} size="xl" />
        )}
        </span>
      </BoxArt>
      <BoxText className="pls-text" onClick={box.text.onClick}>
        <span className="pls-name t-label">
          <span className="pls-name-text box-title" dir="auto" title={p.name}>
            {p.name}
          </span>
          {p.smart ? <Icon name="filter" size="sm" className="pls-pin" label={t("sm.eyebrow")} /> : null}
          {pinned ? <Icon name="pin" size="sm" className="pls-pin" label={t("playlists.pinned")} /> : null}
        </span>
        {facts ? <span className="t-meta pls-meta">{facts}</span> : null}
        <span className="t-meta pls-meta">{when}</span>
      </BoxText>
    </div>
  );
}
