// Albums (CR-05): directory header (count, Grid · List · Split, Sort · Quality · Source) → the view. Views share
// one album view (Rust), its row blocks, the selection and the menus. Grid: fluid covers, 7 → 3 across with
// Ctrl + scroll or pinch (snapped, "N across" readout, remembered, one-time tip), virtualized by row, A–Z / decade
// rail. List and Split live in their own files. The 1.0 inline preview is gone (click opens the album page).
import { RAIL_LETTERS } from "../../library/rail";
import { pinMenuEntry } from "../../library/pins";
import { actions } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { useFavVersion } from "../../library/collections";
import type { Virtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { albums, useArtVersion, type AlbumRow, type AlbumScope, type AlbumSortKey, type AlbumView, type FormatFilter } from "../../library/albums";
import { library } from "../../library/client";
import { player, usePlayingAlbum, useQueue } from "../../library/player";
import { useLibraryStatus } from "../../library/status";
import { t, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs } from "../../prefs/prefs";
import { useBreakpoint } from "../../shell/breakpoints";
import { drawerKey, drawerOf, setDrawer } from "../../shell/drawer";
import { navigate, saveEntry, type AlbumGridPosition, type NavEntry } from "../../shell/nav";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { Button, IconButton } from "../../ui/controls";
import { ToolButton } from "../TableControls";
import { CommandBar, PageHeader, QualityMenu } from "../../ui/CommandBar";
import { barPad, createRangeStore, scrollToIndexUnder, useQuietVirtualizer, useScrollMargin, offsetIn, type RangeStore, useRemeasure } from "../../ui/quiet-virtual";
import { deciderIndex } from "../group/years";
import { CardRow, type CardHandlers } from "./AlbumCard";
import { playAlbum } from "./AlbumActions";
import { AlbumList } from "./AlbumList";
import { AlbumPreview } from "./AlbumPreview";
import { AlbumSplit } from "./AlbumSplit";
import "./albums.css";

const BLOCK = 120;
const SETTLE_MS = 600;
const ACROSS_MIN = 3;
const ACROSS_MAX = 7;
/** Ctrl + scroll: one wheel notch (100) or a pinch of this much is one step */
const STEP_DELTA = 60;
const READOUT_MS = 1200;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const isRtl = () => document.documentElement.dir === "rtl";

export type AlbumsView = "grid" | "list" | "split";
export const VIEWS: { key: AlbumsView; icon: "grid" | "list" | "split"; label: MessageKey }[] = [
  { key: "grid", icon: "grid", label: "albums.view.grid" },
  { key: "list", icon: "list", label: "albums.view.list" },
  { key: "split", icon: "split", label: "albums.view.split" },
];
/** Ctrl 1–3 */
const VIEW_KEYS = ["Ctrl 1", "Ctrl 2", "Ctrl 3"];
export const SORTS: { key: AlbumSortKey; label: MessageKey }[] = [
  { key: "artist", label: "albums.sort.artist" },
  { key: "title", label: "albums.sort.title" },
  { key: "year", label: "albums.sort.year" },
  { key: "added", label: "albums.sort.added" },
  { key: "lastPlayed", label: "albums.sort.lastPlayed" },
  { key: "plays", label: "albums.sort.plays" },
];
const QUALITIES: { key: FormatFilter; label: MessageKey; short: MessageKey; rule?: MessageKey }[] = [
  { key: "all", label: "albums.format.all", short: "browse.chip.all" },
  { key: "lossless", label: "albums.format.lossless", short: "browse.chip.lossless", rule: "albums.rule.lossless" },
  { key: "hiRes", label: "albums.format.hiRes", short: "browse.chip.hires", rule: "albums.rule.hiRes" },
  { key: "lossy", label: "albums.format.lossy", short: "browse.chip.lossy", rule: "albums.rule.lossy" },
];

/** Selected albums: positions in the current view, or every album. Cleared when the view changes. */
export interface Selection {
  all: boolean;
  set: Set<number>;
  anchor: number;
}
const NONE: Selection = { all: false, set: new Set(), anchor: -1 };
export const isSelected = (s: Selection, i: number) => s.all || s.set.has(i);
export const selectionSize = (s: Selection, count: number) => (s.all ? count : s.set.size);

/** Shared by the three views: the album view's rows, loaded in blocks. */
export interface AlbumData {
  view: AlbumView;
  getAlbum: (i: number) => AlbumRow | undefined;
  ensure: (from: number, to: number) => void;
  /** bumps when a block arrives */
  version: number;
}

/** A genre or decade page (CR-10) hosting the grid: its sort, its header above the grid, and the year jump row's hooks. */
export interface GroupGridHooks {
  sort: AlbumSortKey;
  dir: 1 | -1;
  sortEntries: () => MenuEntry[];
  /** quality of the page (CR-10 + R1 Quality dropdown); the grid lists only albums with tracks of it */
  format: FormatFilter;
  onFormat: (f: FormatFilter) => void;
  /** page header (R1), above the command bar */
  header: ReactNode;
  /** command bar slots the page owns: tabs (Albums · Songs), Quality, extras (year jump row) */
  tabs: ReactNode;
  quality: ReactNode;
  extras?: ReactNode;
  fitKey?: string;
  onView?: (v: AlbumView) => void;
  /** set by the grid: scroll an album index to the top */
  jumpRef?: { current: ((index: number) => void) | null };
  /** the last album index of the top row of the view, as the user scrolls */
  onTop?: (index: number) => void;
}

export function AlbumsPage({ entry, scrollRef, scope, group }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; scope?: "favorites" | AlbumScope; group?: GroupGridHooks }) {
  const client = library();
  const prefs = usePrefs();
  const status = useLibraryStatus();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const favKey = scope === "favorites" ? favVersion : 0;
  const scopeKey = typeof scope === "object" ? `${scope.kind}${scope.key}` : (scope ?? "");
  const [artBump, setArtBump] = useState(0);
  const artVersion = useArtVersion() + artBump;
  const [view, setView] = useState<AlbumView | null>(null);
  const blocks = useRef(new Map<number, (AlbumRow | undefined)[]>());
  const pending = useRef(new Set<number>());
  const [version, bump] = useState(0);
  const [sel, setSel] = useState<Selection>(NONE);
  const mode: AlbumsView = scope ? "grid" : prefs.albumsView;
  const restore = useRef<{ top: number; anchor: AlbumGridPosition["anchor"] } | null>(null);
  // the album whose drawer is open and its place in the view (T2): the page remembers it, the Grid draws it
  const drawer = drawerKey(entry);
  const openAt = useRef<OpenAlbum | null>(null);

  // a source removed in Settings no longer filters (the menu would show All while nothing matched)
  useEffect(() => {
    if (prefs.albumsSource !== null && status.sources.length && !status.sources.some((s) => s.id === prefs.albumsSource)) setPrefs({ albumsSource: null });
  }, [prefs.albumsSource, status.sources]);

  // ---------- data ----------
  useEffect(() => {
    let live = true;
    void client.ready.then(async () => {
      while (live) {
        const saved = entry.albumGrid;
        const openId = drawerOf(drawer)?.id ?? null;
        const locate = [saved?.anchor?.id ?? null, entry.splitId ?? null, openId];
        const v = group && typeof scope === "object"
          ? await albums.query(group.sort, group.dir, group.format, null, 0, BLOCK, locate, scope)
          : scope
          ? await albums.favoritesQuery(prefs.albumsSort, prefs.albumsDir, 0, BLOCK, locate)
          : await albums.query(prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, 0, BLOCK, locate);
        if (!live) return;
        // A scroll can move the anchor, and a click open or close a drawer, while a new view is being prepared.
        if (locate[0] !== (entry.albumGrid?.anchor?.id ?? null) || openId !== (drawerOf(drawer)?.id ?? null)) continue;
        const anchorIndex = v.positions[0] ?? null;
        const openIndex = v.positions[2] ?? null;
        openAt.current = openId !== null && openIndex !== null ? { id: openId, index: openIndex } : null;
        if (v.viewId && openIndex === null) setDrawer(drawer, null); // its album is not in this list
        const anchor = entry.albumGrid?.anchor && anchorIndex !== null ? { ...entry.albumGrid.anchor, index: anchorIndex } : undefined;
        restore.current = { top: entry.scrollTop ?? 0, anchor };
        saveEntry(entry, { albumGrid: { anchor } });
        blocks.current = new Map([[0, v.rows]]);
        pending.current = new Set();
        setSel(NONE);
        setView(v);
        return;
      }
    });
    return () => {
      live = false;
    };
  }, [client, entry, prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, changed, scopeKey, favKey, group?.sort, group?.dir, group?.format]); // eslint-disable-line react-hooks/exhaustive-deps
  const onView = group?.onView;
  useEffect(() => {
    if (view) onView?.(view);
  }, [view, onView]);
  const getAlbum = useCallback((i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK], []);
  const ensure = useCallback(
    (from: number, to: number) => {
      if (!view) return;
      const cache = blocks.current;
      const loading = pending.current;
      for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(view.count - 1, to) / BLOCK); b++) {
        if (cache.has(b) || loading.has(b)) continue;
        loading.add(b);
        void albums.rows(view.viewId, b * BLOCK, BLOCK).then((rows) => {
          loading.delete(b);
          if (blocks.current !== cache) return;
          cache.set(b, rows);
          bump((x) => x + 1);
        });
      }
    },
    [view],
  );
  const data: AlbumData | null = useMemo(() => (view ? { view, getAlbum, ensure, version } : null), [view, getAlbum, ensure, version]);
  const count = view?.count ?? 0;

  // ---------- selection ----------
  const select = useCallback(
    (i: number, mods: { ctrl: boolean; shift: boolean }) =>
      setSel((s) => {
        if (mods.shift && s.anchor >= 0) {
          const set = new Set(s.all ? Array.from({ length: count }, (_, k) => k) : s.set);
          for (let k = Math.min(s.anchor, i); k <= Math.max(s.anchor, i); k++) set.add(k);
          return { all: false, set, anchor: s.anchor };
        }
        const set = new Set(s.all ? Array.from({ length: count }, (_, k) => k) : s.set);
        if (set.has(i)) set.delete(i);
        else set.add(i);
        return { all: false, set, anchor: i };
      }),
    [count],
  );
  const selectAll = useCallback(() => setSel({ all: true, set: new Set(), anchor: 0 }), []);
  const clearSel = useCallback(() => setSel(NONE), []);
  const selCount = selectionSize(sel, count);
  /** album ids + track ids of the selection, in view order */
  const selectionIds = () => (view ? albums.selection(view.viewId, sel.all ? null : [...sel.set]) : Promise.resolve({ albums: [], tracks: [] }));

  // ---------- playing / in queue marks (CR-05) ----------
  const queue = useQueue();
  const playingAlbum = usePlayingAlbum();
  const queuedKey = queue?.upNext.map((r) => r.albumId ?? 0).join() ?? "";
  const queued = useMemo(() => new Set(queuedKey.split(",").map(Number).filter(Boolean)), [queuedKey]);

  // ---------- menus ----------
  const [ctx, setCtx] = useState<{ x: number; y: number; a: AlbumRow | null; index: number; opener: HTMLElement | null } | null>(null);
  const open = (a: AlbumRow) => navigate("album", { albumId: a.id });
  const albumEntries = (a: AlbumRow): MenuEntry[] => {
    const off = a.offline;
    return [
      { id: "play", label: t("album.play"), icon: "play", disabled: off, onSelect: () => playAlbum(a, "play") },
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: off, onSelect: () => playAlbum(a, "next") },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: off, onSelect: () => playAlbum(a, "queue") },
      playlistMenuEntry(a.tracks, () => actions.groupIds("album", a.id), off),
      pinMenuEntry("album", a.id),
      { kind: "separator", id: "s" },
      { id: "open", label: t("album.openPage"), icon: "disc", shortcut: "↵", onSelect: () => open(a) },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !a.artistId, onSelect: () => a.artistId && navigate("artist", { artistId: a.artistId }) },
      ...removeAlbumMenuEntries(a),
    ];
  };
  const selectionEntries = (): MenuEntry[] => {
    const name = t("albums.selection.name", { n: selCount });
    const tracks = () => selectionIds().then((s) => s.tracks);
    return [
      { kind: "heading", id: "h", label: t("albums.selected", { n: selCount }) },
      { id: "play", label: t("album.play"), icon: "play", disabled: !player.available, onSelect: () => void tracks().then((ids) => player.playIds(ids, 0, name)) },
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !player.available, onSelect: () => void tracks().then((ids) => player.add(ids, true)) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !player.available, onSelect: () => void tracks().then((ids) => player.add(ids, false)) },
      playlistMenuEntry(0, tracks, !player.available),
    ];
  };
  const across = useRef(0); // the Grid's current column count, for the Cover size menu
  const setAcross = (n: number) => setPrefs({ albumsAcross: Math.max(ACROSS_MIN, Math.min(ACROSS_MAX, n)), albumsTipSeen: true });
  const sortEntries = (): MenuEntry[] => group ? group.sortEntries() : [
    { kind: "heading", id: "h", label: t("albums.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: prefs.albumsSort === s.key, onSelect: () => setPrefs({ albumsSort: s.key }) })),
    { kind: "separator", id: "s" },
    { id: "asc", label: t("sort.ascending"), checked: prefs.albumsDir === 1, onSelect: () => setPrefs({ albumsDir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: prefs.albumsDir === -1, onSelect: () => setPrefs({ albumsDir: -1 }) },
  ];
  const viewEntries = (): MenuEntry[] => VIEWS.map((v, i) => ({ id: v.key, label: t(v.label), icon: v.icon, shortcut: VIEW_KEYS[i], checked: mode === v.key, onSelect: () => setPrefs({ albumsView: v.key }) }));
  // CR-12: the Albums grid menu (on the grid, not on a card)
  const gridEntries = (): MenuEntry[] => [
    ...(mode === "grid"
      ? [
          {
            id: "size",
            label: t("albums.coverSize"),
            icon: "zoom-in",
            submenu: [
              ...[7, 6, 5, 4, 3].map((n): MenuEntry => ({ id: `a${n}`, label: t("albums.across", { n }), checked: across.current === n, onSelect: () => setAcross(n) })),
              { kind: "separator", id: "s" },
              { id: "bigger", label: t("albums.bigger"), shortcut: t("albums.biggerKey"), disabled: across.current <= ACROSS_MIN, onSelect: () => setAcross(across.current - 1) },
              { id: "smaller", label: t("albums.smaller"), shortcut: t("albums.smallerKey"), disabled: across.current >= ACROSS_MAX, onSelect: () => setAcross(across.current + 1) },
            ],
          } satisfies MenuEntry,
          { kind: "separator", id: "s1" } as MenuEntry,
        ]
      : []),
    { id: "sort", label: t("albums.sortBy"), icon: "sort", submenu: sortEntries() },
    ...(scope ? [] : [{ id: "view", label: t("albums.viewMenu"), icon: "layout", submenu: viewEntries() } satisfies MenuEntry]),
    { kind: "separator", id: "s2" },
    { id: "all", label: t("albums.selectAll"), shortcut: "Ctrl A", disabled: count === 0, onSelect: selectAll },
    { id: "art", label: t("albums.refreshArt"), icon: "image", onSelect: () => setArtBump((x) => x + 1) },
  ];
  const ctxEntries = (c: NonNullable<typeof ctx>): MenuEntry[] =>
    c.a === null ? gridEntries() : selCount > 1 && isSelected(sel, c.index) ? selectionEntries() : albumEntries(c.a);
  const openCtx = useCallback((c: NonNullable<typeof ctx>) => setCtx(c), []);

  // ---------- header ----------
  const sortMenu = useMenu();
  const srcMenu = useMenu();
  const srcEntries: MenuEntry[] = [
    { id: "all", label: t("albums.source.all"), checked: prefs.albumsSource === null, onSelect: () => setPrefs({ albumsSource: null }) },
    ...status.sources.map((s): MenuEntry => ({ id: String(s.id), label: s.path, checked: prefs.albumsSource === s.id, onSelect: () => setPrefs({ albumsSource: s.id }) })),
  ];
  const sourceName = status.sources.find((s) => s.id === prefs.albumsSource)?.path;
  const format = group ? group.format : prefs.albumsFormat;
  const setFormat = (f: FormatFilter) => (group ? group.onFormat(f) : setPrefs({ albumsFormat: f }));
  const quality = QUALITIES.find((f) => f.key === format)!;
  // Genre / Decade pages: view.total is the whole library, so the scope shows its own count ("55 albums", S6); an
  // active Quality shows in its button
  const filtered = !group && view !== null && view.count !== view.total;
  // Ctrl 1–3 switch the view (not on the Favorites tab, which has its own Ctrl keys)
  useEffect(() => {
    if (scope) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const i = ["1", "2", "3"].indexOf(e.key);
      if (i < 0) return;
      e.preventDefault();
      setPrefs({ albumsView: VIEWS[i].key });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scope]);

  const shared = { data, sel, select, selectAll, clearSel, open, openCtx, playingAlbum, queued, artVersion, scrollRef, entry };
  const qualityEmpty = view !== null && count === 0 && format !== "all";
  const sortKey = group ? group.sort : prefs.albumsSort;
  const sortDir = group ? group.dir : prefs.albumsDir;
  const sortLabel = SORTS.find((s) => s.key === sortKey)?.label ?? "albums.sort.artist";

  return (
    <div className="page al-page-grid" data-view={mode}>
      {group ? group.header : scope ? null : <PageHeader title={t("albums.title")} meta={selCount > 0 ? t("albums.selected", { n: selCount }) : view ? t("albums.meta", { n: view.total }) : null} metaFiltered={selCount > 0} />}
      {scope && !group ? null : (
        <CommandBar
          label={t("albums.title")}
          sticky={!!group}
          fitKey={group?.fitKey ?? document.documentElement.lang}
          tabs={group?.tabs}
          count={
            view ? (
              <span data-filtered={filtered || undefined} aria-live="polite">
                {filtered ? t(format !== "all" ? "albums.metaFilteredQ" : "albums.metaFiltered", { shown: view.count, total: view.total, quality: t(quality.label) }) : t("albums.meta", { n: group ? view.count : view.total })}
              </span>
            ) : null
          }
          quality={group ? group.quality : <QualityMenu<FormatFilter> value={format} all="all" options={QUALITIES.map((q) => ({ value: q.key, label: t(q.short) }))} onChange={setFormat} />}
          extras={
            group ? (
              group.extras
            ) : (
              <ToolButton onOpen={(el) => srcMenu.openFromButton(el, "start")} expanded={!!srcMenu.state}>
                <span className="tm-tbtn-key">{t("albums.source.button")}</span>
                <span className="tm-tbtn-val al-src-val" dir="auto">
                  {sourceName ?? t("albums.source.allShort")}
                </span>
              </ToolButton>
            )
          }
          view={
            group ? undefined : (
              <div className="tm-dens al-views" role="radiogroup" aria-label={t("albums.viewMenu")}>
                {VIEWS.map((v, i) => (
                  <IconButton
                    key={v.key}
                    icon={v.icon}
                    size="sm"
                    label={t(v.label)}
                    shortcut={VIEW_KEYS[i]}
                    role="radio"
                    aria-checked={mode === v.key}
                    className="tm-dens-btn"
                    onClick={() => setPrefs({ albumsView: v.key })}
                  />
                ))}
              </div>
            )
          }
          sort={
            <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
              <span className="tm-tbtn-key">{t("sort.button")}</span>
              <span className="tm-tbtn-val">
                {t(sortLabel)} {sortDir === 1 ? "↑" : "↓"}
              </span>
            </ToolButton>
          }
        />
      )}
      {sortMenu.state ? <Menu entries={sortEntries()} anchor={sortMenu.state.anchor} label={t("sort.button")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      {srcMenu.state ? <Menu entries={srcEntries} anchor={srcMenu.state.anchor} label={t("albums.source.button")} onClose={srcMenu.close} returnFocus={srcMenu.state.opener} /> : null}

      {view && count === 0 ? (
        qualityEmpty ? (
          // CR-13: a Quality filter with no albums: the rule in one line, one way out
          <div className="al-empty">
            <p className="t-heading">{t("albums.empty.quality", { quality: t(quality.label) })}</p>
            {quality.rule ? <p className="t-body tl-muted">{t(quality.rule)}</p> : null}
            <Button variant="secondary" onClick={() => setFormat("all")}>
              {t("albums.empty.showAll")}
            </Button>
          </div>
        ) : (
          <div className="al-empty">
            <p className="t-heading">{t("albums.empty.title")}</p>
            {filtered || prefs.albumsSource !== null ? <p className="t-body tl-muted">{t("albums.empty.filtered")}</p> : null}
          </div>
        )
      ) : mode === "list" ? (
        <AlbumList {...shared} />
      ) : mode === "split" ? (
        <AlbumSplit {...shared} />
      ) : (
        <AlbumGridView {...shared} group={group} drawer={drawer} openAt={openAt} restore={restore} across={across} setAcross={setAcross} tipSeen={prefs.albumsTipSeen || !!scope} preferred={prefs.albumsAcross} />
      )}
      {ctx ? (
        <Menu
          entries={ctxEntries(ctx)}
          anchor={{ x: ctx.x, y: ctx.y }}
          label={ctx.a ? t("ctx.label", { name: ctx.a.title }) : t("albums.grid.label")}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener ?? undefined}
        />
      ) : null}
    </div>
  );
}

/** What every view gets from the page. */
export interface ViewProps {
  data: AlbumData | null;
  sel: Selection;
  select: (i: number, mods: { ctrl: boolean; shift: boolean }) => void;
  selectAll: () => void;
  clearSel: () => void;
  open: (a: AlbumRow) => void;
  openCtx: (c: { x: number; y: number; a: AlbumRow | null; index: number; opener: HTMLElement | null }) => void;
  playingAlbum: number;
  queued: Set<number>;
  artVersion: number;
  scrollRef: RefObject<HTMLElement | null>;
  entry: NavEntry;
}

/** Ctrl A selects all, Esc clears (Grid and List). */
type SelectionProps = Pick<ViewProps, "selectAll" | "clearSel" | "sel">;
export function selectionKeys(e: KeyboardEvent, p: SelectionProps) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
    p.selectAll();
    return true;
  }
  if (e.key === "Escape" && (p.sel.all || p.sel.set.size > 0)) {
    p.clearSel();
    return true;
  }
  return false;
}

/** Marks for one row of albums ("s" selected, "p" playing, "q" in queue), joined for memo. */
export function rowMarks(row: (AlbumRow | undefined)[], first: number, p: Pick<ViewProps, "sel" | "playingAlbum" | "queued">) {
  return row
    .map((a, c) => (isSelected(p.sel, first + c) ? "s" : "") + (a && a.id === p.playingAlbum ? "p" : a && p.queued.has(a.id) ? "q" : ""))
    .join();
}

// ---------- Grid ----------

interface OpenAlbum {
  id: number;
  index: number;
}

interface GridProps extends ViewProps {
  /** where the page remembers its open album, and that album's place in the current view */
  drawer: string;
  openAt: RefObject<OpenAlbum | null>;
  restore: RefObject<{ top: number; anchor: AlbumGridPosition["anchor"] } | null>;
  across: RefObject<number>;
  setAcross: (n: number) => void;
  tipSeen: boolean;
  preferred: number | null;
  group?: GroupGridHooks;
}

function AlbumGridView(p: GridProps) {
  const { data, scrollRef, entry, restore } = p;
  const { mode } = useBreakpoint();
  const view = data?.view ?? null;
  const getAlbum = data?.getAlbum ?? (() => undefined);
  const [focus, setFocus] = useState(entry.focus ?? 0);
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // The grid is first laid out before the scrollbar exists, so its width (and column count) changes once more right after
  // a restore. Until that settles, or the user takes over, the saved position stays the target and is not overwritten.
  const settle = useRef<{ top: number; anchor: AlbumGridPosition["anchor"]; until: number } | null>(null);
  const settling = () => settle.current !== null && performance.now() < settle.current.until;

  // ---------- layout: covers across (CR-05) ----------
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    let previous = el.getBoundingClientRect().width;
    let frame = 0;
    setWidth(previous);
    const ro = new ResizeObserver(([e]) => {
      const next = e.contentRect.width;
      if (previous === next) return;
      previous = next;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const s = settling() ? settle.current : null;
        restore.current ??= s ? { top: s.top, anchor: s.anchor } : { top: entry.scrollTop ?? 0, anchor: entry.albumGrid?.anchor };
        setWidth(next);
      });
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [entry]); // eslint-disable-line react-hooks/exhaustive-deps
  const { cols, rowH, px } = useMemo(() => {
    const gapX = cssPx("--space-300");
    const fit = (min: number) => Math.max(1, Math.floor((width + gapX) / (min + gapX)));
    // fitted to the width (min card) until the user picks a size; a picked size never makes covers smaller than art.md
    const c = p.preferred ? Math.min(p.preferred, fit(cssPx("--art-md"))) : Math.min(ACROSS_MAX, fit(cssPx("--album-card-min")));
    const cardW = width ? (width - gapX * (c - 1)) / c : cssPx("--album-card-min");
    // art + 6 + title line + 2 + meta line, then the row gap
    const text = cssPx("--space-150") + cssPx("--type-label-line") + cssPx("--space-050") + cssPx("--type-meta-line");
    return { cols: c, rowH: cardW + text + cssPx("--space-400"), px: (cardW * devicePixelRatio > 256 ? 512 : 256) as 256 | 512 };
  }, [width, p.preferred]);
  p.across.current = cols;
  const count = view?.count ?? 0;
  const rows = Math.ceil(count / cols);
  // Tarek, 2026-12-07: a click opens the inline preview under the card's row (as on Home), a double click the album page.
  // The preview is one more virtual item after that row.
  // It stays open for as long as its album is in the list (T2): a new view brings the album's new place with it.
  const [expanded, setExpandedState] = useState<OpenAlbum | null>(null);
  const [placedView, setPlacedView] = useState(-1);
  if (view && view.viewId !== placedView) {
    setPlacedView(view.viewId);
    setExpandedState(p.openAt.current);
  }
  const byUser = useRef(false); // opened here, not found open: only then the drawer takes the focus
  const setExpanded = (next: OpenAlbum | null) => {
    byUser.current = true;
    p.openAt.current = next;
    setDrawer(p.drawer, next?.id ?? null);
    setExpandedState(next);
  };
  const previewRow = expanded ? Math.floor(expanded.index / cols) : -1;
  const isPreview = (i: number) => expanded !== null && i === previewRow + 1;
  const cardRowOf = (i: number) => (expanded !== null && i > previewRow + 1 ? i - 1 : i);
  const itemOfRow = (r: number) => (expanded !== null && r > previewRow ? r + 1 : r);

  const known = drawerOf(p.drawer);
  // the height it had last time, with the row gap under it, so a restored scroll position fits
  const previewHeight = expanded && known?.id === expanded.id && known.height ? known.height + cssPx("--space-400") : rowH * 2.2;

  const scrollMargin = useScrollMargin(gridRef, scrollRef, [view !== null]);
  /** the pinned command bar over the grid (Genre and Decade pages, T8b); 0 on Albums, where the bar scrolls away */
  const pad = () => (p.group ? barPad(gridRef.current) : 0);
  // Scrolling does not re-render this page: the virtualizer reports to a range store and only <GridLayer>
  // re-renders, when a row enters or leaves (same plumbing as All Music, R-01).
  const ranges = useMemo(() => createRangeStore(1), []);
  const ensureRef = useRef(data?.ensure);
  ensureRef.current = data?.ensure;
  const virtualizer = useQuietVirtualizer(
    {
      count: rows + (expanded ? 1 : 0),
      getScrollElement: () => scrollRef.current,
      estimateSize: (i) => (isPreview(i) ? previewHeight : rowH),
      overscan: 2,
      scrollMargin,
      useAnimationFrameWithResizeObserver: true,
      getItemKey: (i) => (isPreview(i) ? `p${expanded?.id}` : `r${cardRowOf(i)}`),
    },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      if (vi.length) ensureRef.current?.(cardRowOf(first) * cols - cols, (cardRowOf(last) + 1) * cols - 1 + cols * 2);
      if (!view || !scrollRef.current) return;
      const scrollTop = scrollRef.current.scrollTop;
      const top = scrollTop + pad(); // the first line that shows, under a pinned bar
      // +1: a jump lands the row's top edge exactly there, and a rounded scrollTop must not read as the row above
      const item = top + 1 >= scrollMargin ? v.getVirtualItemForOffset(top + 1) : undefined;
      const rowOf = (it: { index: number }) => (isPreview(it.index) && expanded ? Math.floor(expanded.index / cols) : cardRowOf(it.index));
      const topRow = item ? rowOf(item) : 0;
      const topIndex = topRow * cols;
      // the year row marks the row that fills the top of the view: a row counts once more than half of it shows
      // (a jump puts it whole at the top); its last album decides, so a year that starts mid-row is the one marked
      const shown = top + rowH / 2 >= scrollMargin ? v.getVirtualItemForOffset(top + rowH / 2) : undefined;
      p.group?.onTop?.(shown ? deciderIndex(rowOf(shown), cols, view.count) : 0);
      if (restore.current || settling()) return;
      const index = topIndex;
      const id = getAlbum(index)?.id;
      const anchor = item && id !== undefined ? { id, index, offset: top - item.start, preview: isPreview(item.index) } : undefined;
      saveEntry(entry, { scrollTop, albumGrid: { anchor } });
    },
  );
  useRemeasure(virtualizer, [rowH, cols, virtualizer, expanded]);
  // ---------- history: scroll and focus; a new size keeps the album at the top in place ----------
  useLayoutEffect(() => {
    const saved = restore.current;
    const el = scrollRef.current;
    if (!saved || !view || !width || !el || scrollMargin !== (gridRef.current ? offsetIn(gridRef.current, scrollRef.current) : -1)) return;
    const anchor = saved.anchor;
    virtualizer.setOptions({ ...virtualizer.options, scrollPaddingStart: pad() });
    const inDrawer = !!anchor?.preview && expanded !== null && Math.floor(anchor.index / cols) === previewRow;
    const item = anchor ? (inDrawer ? previewRow + 1 : itemOfRow(Math.floor(anchor.index / cols))) : -1;
    const start = item >= 0 ? virtualizer.getOffsetForIndex(item, "start")?.[0] : undefined; // already clear of a pinned bar (scrollPaddingStart)
    el.scrollTop = start === undefined ? saved.top : start + Math.min(anchor?.offset ?? 0, (inDrawer ? previewHeight : rowH) - 1);
    restore.current = null;
    settle.current = { top: saved.top, anchor, until: performance.now() + SETTLE_MS };
  });
  // the user takes over: wheel, keys, touch or a click on the scrollbar end the settling
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const stop = () => (settle.current = null);
    const events = ["wheel", "keydown", "pointerdown", "touchstart"] as const;
    events.forEach((e) => el.addEventListener(e, stop, { passive: true }));
    return () => events.forEach((e) => el.removeEventListener(e, stop));
  }, [scrollRef]);
  useEffect(() => saveEntry(entry, { focus }), [entry, focus]);

  // ---------- Ctrl + scroll / pinch: 7 → 3 across, snapped (CR-05); webview zoom stays off ----------
  const [readout, setReadout] = useState<number | null>(null);
  const colsRef = useRef(cols);
  colsRef.current = cols;
  const step = useRef({ acc: 0, timer: 0 });
  const resize = (n: number) => {
    const next = Math.max(ACROSS_MIN, Math.min(ACROSS_MAX, n));
    window.clearTimeout(step.current.timer);
    setReadout(next);
    step.current.timer = window.setTimeout(() => setReadout(null), READOUT_MS);
    if (next === colsRef.current) return;
    // keep the album at the top of the view in place
    const a = entry.albumGrid?.anchor;
    restore.current = { top: scrollRef.current?.scrollTop ?? 0, anchor: a ? { ...a, offset: 0 } : undefined };
    p.setAcross(next);
  };
  const resizeRef = useRef(resize);
  resizeRef.current = resize;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const s = step.current;
      s.acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      if (Math.abs(s.acc) < STEP_DELTA) return;
      // wheel up / pinch out → bigger covers → fewer across
      const dir = s.acc > 0 ? 1 : -1;
      s.acc = 0;
      resizeRef.current(colsRef.current + dir);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      window.clearTimeout(step.current.timer); // eslint-disable-line react-hooks/exhaustive-deps
    };
  }, [scrollRef]);

  // ---------- interaction ----------
  const pendingFocus = useRef(-1);
  const [, rerender] = useState(0);
  const focusCard = (i: number) => {
    const j = Math.max(0, Math.min(count - 1, i));
    setFocus(j);
    scrollToIndexUnder(virtualizer, itemOfRow(Math.floor(j / cols)), "auto", pad());
    pendingFocus.current = j; // focused once its card is rendered (after the scroll)
    rerender((x) => x + 1);
  };
  const jumpRef = useRef((_: number) => {});
  jumpRef.current = (index: number) => {
    scrollToIndexUnder(virtualizer, itemOfRow(Math.floor(index / cols)), "start", pad());
    setFocus(index);
  };
  const jump = useCallback((index: number) => jumpRef.current(index), []);
  if (p.group?.jumpRef) p.group.jumpRef.current = jump;
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".al-preview")) return; // the preview handles its own keys
    if (e.key === "Escape" && expanded) {
      setExpanded(null);
      return e.preventDefault();
    }
    if (selectionKeys(e, p)) return e.preventDefault();
    const fwd = isRtl() ? "ArrowLeft" : "ArrowRight";
    const back = isRtl() ? "ArrowRight" : "ArrowLeft";
    const a = getAlbum(focus);
    if (e.key === fwd) focusCard(focus + 1);
    else if (e.key === back) focusCard(focus - 1);
    else if (e.key === "ArrowDown") focusCard(focus + cols);
    else if (e.key === "ArrowUp") focusCard(focus - cols);
    else if (e.key === "Home") focusCard(0);
    else if (e.key === "End") focusCard(count - 1);
    else if (e.key === "Enter" && a) (e.ctrlKey || e.metaKey ? p.open(a) : handlers.current.toggle(focus, a));
    else if (e.key === " " && a) p.select(focus, { ctrl: true, shift: e.shiftKey });
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && view?.railKind === "letters") {
      // type a letter: jump to it (XC-AZRail keyboard)
      const k = e.key.toUpperCase();
      const hit = view.rail.find((r) => r.label === (/[A-Z]/.test(k) ? k : /[0-9]/.test(k) ? "#" : ""));
      if (!hit) return;
      scrollToIndexUnder(virtualizer, itemOfRow(Math.floor(hit.index / cols)), "start", pad());
      setFocus(hit.index);
      pendingFocus.current = hit.index;
    } else return;
    e.preventDefault();
  };
  const handlers = useRef<CardHandlers>(null!);
  handlers.current = {
    toggle: (i, a) => {
      if (p.sel.all || p.sel.set.size > 0) p.clearSel();
      setExpanded(expanded?.id === a.id ? null : { id: a.id, index: i });
    },
    click: (i, _a, mods) => p.select(i, mods),
    open: p.open,
    setCtx: (c) => p.openCtx({ ...c, index: Number(c.opener.closest<HTMLElement>("[data-album-index]")?.dataset.albumIndex ?? -1) }),
    setFocus,
    play: (a) => playAlbum(a, "play"),
  };

  // the decade page's years are a row above the grid (CR-10), not a rail
  const showRail = mode !== "rail" && view !== null && view.railKind !== "none" && view.railKind !== "years" && view.count > 0;
  const [tipOpen, setTipOpen] = useState(!p.tipSeen);
  return (
    <div
      className="al-body"
      data-rail={showRail || undefined}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest(".al-card, .al-rail")) return;
        e.preventDefault();
        p.openCtx({ x: e.clientX, y: e.clientY, a: null, index: -1, opener: null });
      }}
    >
      <div className="al-overlay" aria-live="polite">
        {readout !== null ? (
          <span className="al-readout t-label">
            <strong>{t("albums.across", { n: readout })}</strong>
            <span className="al-readout-steps" aria-hidden>
              {[7, 6, 5, 4, 3].map((n) => (
                <span key={n} data-on={n === readout || undefined}>
                  {n}
                </span>
              ))}
            </span>
          </span>
        ) : null}
      </div>
      <div ref={gridRef} className="al-grid" role="grid" aria-label={t("albums.grid.label")} aria-rowcount={rows} aria-colcount={cols} aria-multiselectable onKeyDown={onGridKey}>
        <GridLayer
          ranges={ranges}
          virtualizer={virtualizer}
          scrollMargin={scrollMargin}
          cols={cols}
          count={count}
          focus={focus}
          getAlbum={getAlbum}
          handlers={handlers}
          pendingFocus={pendingFocus}
          gridRef={gridRef}
          artVersion={p.artVersion}
          px={px}
          marks={(row, first) => rowMarks(row, first, p)}
          version={data?.version ?? 0}
          expanded={expanded}
          previewRow={previewRow}
          drawer={p.drawer}
          byUser={byUser}
          onClosePreview={() => {
            if (!expanded) return;
            const i = expanded.index;
            setExpanded(null);
            focusCard(i);
          }}
        />
      </div>
      {showRail && view ? <Rail view={view} onJump={jump} /> : null}
      {tipOpen && !p.tipSeen ? (
        <div className="al-tip-dock">
          <div className="al-tip t-label" role="status">
            {t("albums.tip")}
            <button
              type="button"
              className="al-tip-ok t-label"
              onClick={() => {
                setTipOpen(false);
                setPrefs({ albumsTipSeen: true });
              }}
            >
              {t("albums.tip.ok")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface GridLayerProps {
  ranges: RangeStore;
  virtualizer: Virtualizer<HTMLElement, Element>;
  scrollMargin: number;
  cols: number;
  count: number;
  focus: number;
  getAlbum: (i: number) => AlbumRow | undefined;
  handlers: RefObject<CardHandlers>;
  pendingFocus: RefObject<number>;
  gridRef: RefObject<HTMLDivElement | null>;
  artVersion: number;
  px: 256 | 512;
  marks: (row: (AlbumRow | undefined)[], first: number) => string;
  version: number;
  expanded: { id: number; index: number } | null;
  previewRow: number;
  drawer: string;
  byUser: RefObject<boolean>;
  onClosePreview: () => void;
}

/** The only part that re-renders while scrolling (when a row enters or leaves) or when albums arrive. */
function GridLayer({ ranges, virtualizer, scrollMargin, cols, count, focus, getAlbum, handlers, pendingFocus, gridRef, artVersion, px, marks, expanded, previewRow, drawer, byUser, onClosePreview }: GridLayerProps) {
  useSyncExternalStore(ranges.subscribe, ranges.get);
  // the peek's height changes after it mounts (album loads, columns switch): the range store only re-renders when a row
  // enters or leaves, so take the new size and re-place the rows below it now
  const [, repaint] = useReducer((n: number) => n + 1, 0);
  const onPeekResize = useCallback(() => {
    const el = gridRef.current?.querySelector<HTMLElement>(".al-vrow-preview");
    const index = Number(el?.dataset.index);
    if (!el || !Number.isFinite(index)) return;
    virtualizer.resizeItem(index, el.getBoundingClientRect().height);
    repaint();
  }, [gridRef, virtualizer]);
  // keyboard focus waits until its card is rendered (after a scroll)
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-album-index="${pendingFocus.current}"]:not(.al-card-skel)`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });
  return (
    <>
      <div className="al-sizer" style={{ blockSize: virtualizer.getTotalSize() }} />
      {virtualizer.getVirtualItems().map((v) => {
        const top = v.start - scrollMargin;
        if (expanded && v.index === previewRow + 1) {
          return (
            <div key={v.key} ref={virtualizer.measureElement} data-index={v.index} role="row" className="al-vrow al-vrow-preview" style={{ translate: `0 ${top}px` }}>
              <div role="gridcell" aria-colspan={cols}>
                <AlbumPreview id={expanded.id} drawer={drawer} takeFocus={byUser.current} onClose={onClosePreview} onResize={onPeekResize} />
              </div>
            </div>
          );
        }
        const r = expanded && v.index > previewRow + 1 ? v.index - 1 : v.index;
        const first = r * cols;
        const row: (AlbumRow | undefined)[] = [];
        for (let c = 0; c < cols && first + c < count; c++) row.push(getAlbum(first + c));
        return (
          <CardRow
            key={v.key}
            r={r}
            first={first}
            cols={cols}
            top={top}
            row={row}
            idsKey={row.map((a) => a?.id ?? 0).join()}
            focus={focus >= first && focus < first + cols ? focus : -1}
            expandedId={expanded?.id ?? -1}
            handlers={handlers}
            artVersion={artVersion}
            marks={marks(row, first)}
            px={px}
          />
        );
      })}
    </>
  );
}

/** XC-AZRail: letters for name sorts (A–Z # ?, CR-11), decades for Year. Unavailable entries are disabled. */
export const Rail = memo(function Rail({ view, onJump }: { view: Pick<AlbumView, "railKind" | "rail">; onJump: (index: number) => void }) {
  const labels: readonly string[] = view.railKind === "letters" ? RAIL_LETTERS : view.rail.map((r) => r.label);
  const at = new Map(view.rail.map((r) => [r.label, r.index]));
  return (
    <nav className="al-rail" aria-label={t("albums.rail.label")}>
      {labels.map((l) => {
        const index = at.get(l);
        const aria =
          view.railKind === "decades"
            ? t("albums.rail.decade", { decade: l })
            : l === "#"
              ? t("albums.rail.other")
              : l === "?"
                ? t("albums.rail.unknown")
                : t("albums.rail.letter", { letter: l });
        return (
          <button key={l} type="button" className="al-rail-btn t-caption" disabled={index === undefined} aria-label={aria} onClick={() => index !== undefined && onJump(index)}>
            {view.railKind === "decades" && l !== "…" ? l.slice(2) : l}
          </button>
        );
      })}
    </nav>
  );
});
