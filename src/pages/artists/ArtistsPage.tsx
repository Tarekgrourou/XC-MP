// Artists (screen 06): directory header (count · filter · Sort) → virtualized XC-DirectoryRow list of album
// artists → A–Z rail for the Name sort (hidden below 1100). List only in v1: the Grid / List / Split switch is
// hidden (build correction). Featured-only artists are reached through search and "Go to artist".
import { pinMenuEntry } from "../../library/pins";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { favorites as favoritesApi, useFavVersion } from "../../library/collections";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from "react";
import { artists, type ArtistRow, type ArtistSortKey, type ArtistView } from "../../library/artists";
import { library } from "../../library/client";
import { list, t, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs } from "../../prefs/prefs";
import { useBreakpoint } from "../../shell/breakpoints";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, type RangeStore } from "../../ui/quiet-virtual";
import { ToolButton } from "../TableControls";
import { Rail } from "../albums/AlbumsPage";
import { ArtistAvatar } from "./ArtistAvatar";
import "./artists.css";

const BLOCK = 200;
const CHUNK = 8;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const SORTS: { key: ArtistSortKey; label: MessageKey }[] = [
  { key: "name", label: "artists.sort.name" },
  { key: "plays", label: "artists.sort.plays" },
  { key: "recent", label: "artists.sort.recent" },
  { key: "added", label: "artists.sort.added" },
];

export function artistMenu(a: { id: number; name: string; tracks?: number }): MenuEntry[] {
  return [
    { id: "play", label: t("album.play"), icon: "play", onSelect: () => void import("../../library/actions").then((m) => m.actions.playGroup("artist", a.id, a.name, "play")) },
    { id: "next", label: t("ctx.playNext"), icon: "pnext", onSelect: () => void import("../../library/actions").then((m) => m.actions.playGroup("artist", a.id, a.name, "next")) },
    { id: "queue", label: t("ctx.addToQueue"), icon: "addq", onSelect: () => void import("../../library/actions").then((m) => m.actions.playGroup("artist", a.id, a.name, "queue")) },
    playlistMenuEntry(a.tracks ?? 0, () => import("../../library/actions").then((m) => m.actions.groupIds("artist", a.id))),
    pinMenuEntry("artist", a.id),
    { kind: "separator", id: "s" },
    { id: "open", label: t("ctx.goToArtist"), icon: "user", onSelect: () => navigate("artist", { artistId: a.id }) },
  ];
}

export function ArtistsPage({ entry, scrollRef, scope }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; scope?: "favorites" }) {
  const client = library();
  const prefs = usePrefs();
  const { mode } = useBreakpoint();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const favKey = scope ? favVersion : 0;
  const [filter, setFilter] = useState(entry.filter ?? "");
  const [view, setView] = useState<ArtistView | null>(null);
  const blocks = useRef(new Map<number, ArtistRow[]>());
  const pending = useRef(new Set<number>());
  const [, bump] = useState(0);
  const [focus, setFocus] = useState(entry.focus ?? 0);
  const listRef = useRef<HTMLDivElement>(null);
  const restored = useRef(!entry.scrollTop);
  const pendingFocus = useRef(-1);

  useEffect(() => {
    let live = true;
    void client.ready.then(() =>
      (scope ? favoriteArtistsView(filter) : artists.query(prefs.artistsSort, prefs.artistsDir, filter, 0, BLOCK)).then((v) => {
        if (!live) return;
        // a favorites view arrives whole: split it into blocks so nothing is fetched while scrolling
        blocks.current = new Map(scope ? Array.from({ length: Math.ceil(v.rows.length / BLOCK) }, (_, b) => [b, v.rows.slice(b * BLOCK, (b + 1) * BLOCK)]) : [[0, v.rows]]);
        pending.current.clear();
        setView(v);
      }),
    );
    return () => {
      live = false;
    };
  }, [client, prefs.artistsSort, prefs.artistsDir, filter, changed, scope, favKey]);
  useEffect(() => saveEntry(entry, { filter, focus }), [entry, filter, focus]);
  const getArtist = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    if (!view) return;
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(view.count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const viewId = view.viewId;
      void artists.rows(viewId, b * BLOCK, BLOCK).then((rows) => {
        pending.current.delete(b);
        if (viewId !== view.viewId) return;
        blocks.current.set(b, rows);
        bump((x) => x + 1);
      });
    }
  };
  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;

  const count = view?.count ?? 0;
  const rowH = useMemo(() => cssPx("--row-directory"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    if (listRef.current) setScrollMargin(listRef.current.offsetTop);
  }, [view !== null]);
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const virtualizer = useQuietVirtualizer({ count, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin }, (v) => {
    const vi = v.getVirtualItems();
    const first = vi[0]?.index ?? 0;
    const last = vi[vi.length - 1]?.index ?? -1;
    ranges.set(first, last, v.options.count);
    ensureRef.current(first - BLOCK / 4, last + BLOCK / 2);
    if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
  });
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });

  const focusRow = (i: number) => {
    const j = Math.max(0, Math.min(count - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
    pendingFocus.current = j;
    bump((x) => x + 1);
  };
  const jumpRef = useRef((_: number) => {});
  jumpRef.current = (index: number) => {
    virtualizer.scrollToIndex(index, { align: "start" });
    setFocus(index);
  };
  const jump = useCallback((index: number) => jumpRef.current(index), []);
  const pageRows = () => Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 400) / rowH) - 1);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const a = getArtist(focus);
    if (e.key === "ArrowDown") focusRow(focus + 1);
    else if (e.key === "ArrowUp") focusRow(focus - 1);
    else if (e.key === "PageDown") focusRow(focus + pageRows());
    else if (e.key === "PageUp") focusRow(focus - pageRows());
    else if (e.key === "Home") focusRow(0);
    else if (e.key === "End") focusRow(count - 1);
    else if (e.key === "Enter" && a) navigate("artist", { artistId: a.id });
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && (scope !== undefined || prefs.artistsSort === "name") && view) {
      const k = e.key.toUpperCase();
      const hit = view.rail.find((r) => r.label === (/[A-Z]/.test(k) ? k : /[0-9]/.test(k) ? "#" : ""));
      if (!hit) return;
      focusRow(hit.index);
    } else return;
    e.preventDefault();
  };
  const [ctx, setCtx] = useState<{ x: number; y: number; a: ArtistRow; opener: HTMLElement } | null>(null);
  const handlers = useRef({ open: (a: ArtistRow) => navigate("artist", { artistId: a.id }), setFocus, setCtx });
  handlers.current = { open: (a: ArtistRow) => navigate("artist", { artistId: a.id }), setFocus, setCtx };

  const sortMenu = useMenu();
  const sortEntries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("artists.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: prefs.artistsSort === s.key, onSelect: () => setPrefs({ artistsSort: s.key }) })),
    { kind: "separator", id: "s" },
    { id: "asc", label: t("sort.ascending"), checked: prefs.artistsDir === 1, onSelect: () => setPrefs({ artistsDir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: prefs.artistsDir === -1, onSelect: () => setPrefs({ artistsDir: -1 }) },
  ];
  const filtered = view !== null && filter.trim() !== "";
  const showRail = mode !== "rail" && view !== null && (scope !== undefined || prefs.artistsSort === "name") && !filtered && count > 0;

  return (
    <div className="page ar-page">
      {scope ? null : <header className="page-header">
        <h1 className="t-title-1">{t("artists.title")}</h1>
        {view ? (
          <span className="t-meta page-meta" data-filtered={filtered || undefined}>
            {filtered ? t("artists.metaFiltered", { shown: view.count, total: view.total }) : t("artists.meta", { n: view.total })}
          </span>
        ) : null}
        <div className="page-actions al-menus">
          <label className="tm-filter ar-filter">
            <Icon name="filter" size="sm" />
            <input
              className="t-body"
              type="search"
              dir="auto"
              placeholder={t("artists.filter.placeholder")}
              aria-label={t("artists.filter.label")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && filter) {
                  e.stopPropagation();
                  setFilter("");
                }
              }}
            />
          </label>
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
            <span className="tm-tbtn-key">{t("sort.button")}</span>
            <span className="tm-tbtn-val">
              {t(SORTS.find((s) => s.key === prefs.artistsSort)!.label)} {prefs.artistsDir === 1 ? "↑" : "↓"}
            </span>
          </ToolButton>
        </div>
      </header>}
      {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("sort.button")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}

      <div className="al-body">
        {view && count === 0 ? (
          <div className="al-empty">
            <p className="t-heading">{t("artists.empty.title")}</p>
            {filtered ? <p className="t-body tl-muted">{t("artists.empty.noMatch", { query: filter.trim() })}</p> : null}
          </div>
        ) : null}
        <div ref={listRef} className="ar-list" role="list" aria-label={t("artists.list.label")} onKeyDown={onKey}>
          <ListLayer ranges={ranges} virtualizer={virtualizer} scrollMargin={scrollMargin} getArtist={getArtist} focus={focus} handlers={handlers} pendingFocus={pendingFocus} listRef={listRef} />
        </div>
        {showRail && view ? <Rail view={{ railKind: "letters", rail: view.rail }} onJump={jump} /> : null}
      </div>
      {ctx ? <Menu entries={artistMenu(ctx.a)} anchor={{ x: ctx.x, y: ctx.y }} label={t("ctx.label", { name: ctx.a.name })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
    </div>
  );
}

interface RowHandlers {
  open: (a: ArtistRow) => void;
  setFocus: (i: number) => void;
  setCtx: (c: { x: number; y: number; a: ArtistRow; opener: HTMLElement }) => void;
}

function ListLayer({
  ranges,
  virtualizer,
  scrollMargin,
  getArtist,
  focus,
  handlers,
  pendingFocus,
  listRef,
}: {
  ranges: RangeStore;
  virtualizer: ReturnType<typeof useQuietVirtualizer>;
  scrollMargin: number;
  getArtist: (i: number) => ArtistRow | undefined;
  focus: number;
  handlers: RefObject<RowHandlers>;
  pendingFocus: RefObject<number>;
  listRef: RefObject<HTMLDivElement | null>;
}) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-artist-index="${pendingFocus.current}"]`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });
  const rowH = virtualizer.options.estimateSize(0);
  const out = [];
  for (let i = r.from; i <= r.to; i++) {
    const a = getArtist(i);
    const top = i * rowH;
    out.push(a ? <ArtistItem key={a.id} index={i} a={a} top={top} focused={i === focus} handlers={handlers} /> : <div key={`s${i}`} className="ar-row ar-row-skel" style={{ translate: `0 ${top}px` }} aria-hidden />);
  }
  void scrollMargin;
  return (
    <>
      <div className="al-sizer" style={{ blockSize: virtualizer.getTotalSize() }} />
      {out}
    </>
  );
}

/** XC-DirectoryRow (artist list): avatar · name · album and track counts (counts drop first when narrow). */
const ArtistItem = memo(function ArtistItem({ index, a, top, focused, handlers }: { index: number; a: ArtistRow; top: number; focused: boolean; handlers: RefObject<RowHandlers> }) {
  return (
    <div
      role="listitem"
      className="ar-row"
      style={{ translate: `0 ${top}px` }}
      data-artist-index={index}
      tabIndex={focused ? 0 : -1}
      aria-label={list([a.name, t("artists.row.albums", { n: a.albums }), t("artists.row.tracks", { n: a.tracks })])}
      onFocus={() => handlers.current.setFocus(index)}
      onClick={() => handlers.current.open(a)}
      onContextMenu={(e) => {
        e.preventDefault();
        handlers.current.setCtx({ x: e.clientX, y: e.clientY, a, opener: e.currentTarget });
      }}
    >
      <ArtistAvatar name={a.name} size="sm" />
      <span className="t-body-strong ar-name" dir="auto">{a.name}</span>
      <span className="t-tech ar-num">{t("artists.row.albums", { n: a.albums })}</span>
      <span className="t-tech ar-num ar-num-tracks">{t("artists.row.tracks", { n: a.tracks })}</span>
    </div>
  );
});

/** Favorites → Artists: every favorite artist by name, as a whole view (with its A–Z rail). */
async function favoriteArtistsView(filter: string): Promise<ArtistView> {
  const all = await favoritesApi.artists();
  const q = fold(filter.trim());
  const rows = q ? all.filter((a) => fold(a.name).includes(q)) : all;
  const rail: { label: string; index: number }[] = [];
  rows.forEach((a, i) => {
    const l = railLetter(a.name);
    if (!rail.some((r) => r.label === l)) rail.push({ label: l, index: i });
  });
  return { viewId: -1, count: rows.length, total: all.length, ms: 0, rail, rowsStart: 0, rows };
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** Same buckets as the backend rail: A–Z (accents folded), "#" for digits and symbols, "…" for other scripts. */
function railLetter(name: string) {
  const c = fold(name).trim()[0];
  if (!c) return "#";
  if (/[a-z]/.test(c)) return c.toUpperCase();
  return c.charCodeAt(0) < 128 ? "#" : "…";
}
