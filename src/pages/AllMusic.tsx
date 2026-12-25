// All Music: XC-TableToolbar (filter · count · density · View · Sort · Columns) · sticky header with sort,
// resize (drag edge, double-click fit, Shift ← →) and move (drag, Ctrl Shift ← →) · virtualized XC-TrackRow list.
import { setRating, useRating } from "../library/rating";
import { RatingStars } from "../ui/Rating";
import { ratingKey, rateTargets } from "../library/rating";
import { rateMenuEntries } from "../library/rate-menu";
import { beginDrag } from "../ui/drag";
import { barPad, createRangeStore, scrollToIndexUnder, useQuietVirtualizer, useScrollMargin, type RangeStore } from "../ui/quiet-virtual";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { library, type ViewInfo } from "../library/client";
import { useHideUnavailable } from "../library/status";
import { player, usePlaying } from "../library/player";
import { navigate, saveEntry, type NavEntry } from "../shell/nav";
import { openSearch } from "../shell/SearchPalette";
import { allLoved, trackStates, type TrackState } from "../library/track-state";
import type { Narrow, SortDir, SortKey, SortSpec, TrackRow } from "../library/types";
import { albumHeads, type GenreRef } from "../library/browse";
import { genreEntries, trackGenres } from "./browse/genre-menu";
import { GroupHead, GroupedSortButton, ViewSegment } from "./browse/SongsParts";
import type { GroupedSortKey } from "./browse/browse-state";
import { formatTime } from "../mock/library";
import { usePrefs } from "../prefs/prefs";
import { Icon } from "../ui/Icon";
import { BoxArt, EqBars } from "../ui/box";
import { Button, IconButton } from "../ui/controls";
import { Menu, useMenu, type MenuAnchor, type MenuEntry, type MenuItem } from "../ui/Menu";
import { playlistMenuEntry } from "../library/playlist-menu";
import { Dialog } from "../ui/Dialog";
import { actions, locateTrack } from "../library/actions";
import { removeMenuEntries } from "../library/remove";
import { num, t } from "../i18n";
import { PropertiesDialog } from "./PropertiesDialog";
import { COL, updateCurrent, useAllMusicView, type ColDef, type ColId, type ViewConfig } from "./all-music-view";
import { ColumnsButton, SortButton, columnsEntries } from "./TableControls";
import { BarFilter, CommandBar } from "../ui/CommandBar";
import { formatDate, formatKbps, formatKhz, formatSize } from "../i18n/format";
import { isFav, toggleFavorites, useFav, useFavVersion } from "../library/collections";
import { FavoriteButton } from "../ui/Favorite";
import { stepFrom } from "../ui/tracklist/selection";
import "./all-music.css";

// ---------- columns (all-music-view.ts) ----------
const FIXED_VARS = ["--control-sm", "--col-title-min", "--control-xs", "--col-time-w", "--control-md"];

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const colMin = (c: ColDef) => cssPx(c.min) * (c.span ?? 1);
const colMax = (c: ColDef) => colMin(c) * 4;
const isRtl = () => document.documentElement.dir === "rtl";

/** Configured columns drop by priority (COLS.p) when the table is too narrow for their widths. */
function useColumns(ref: RefObject<HTMLElement | null>, ids: ColId[], widths: ViewConfig["widths"]) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  const key = ids.join() + JSON.stringify(widths);
  return useMemo(() => {
    const all = ids.map((id) => COL[id]);
    if (!width) return { shown: all, dropped: [] as ColId[] };
    const gap = cssPx("--space-300");
    const pad = cssPx("--space-250") + cssPx("--space-100");
    let cols = [...all];
    const need = (c: ColDef[]) =>
      pad + FIXED_VARS.reduce((s, v) => s + cssPx(v), 0) + c.reduce((s, x) => s + (widths[x.id] ?? colMin(x)), 0) + gap * (FIXED_VARS.length + c.length - 1);
    while (cols.length && need(cols) > width) {
      const lowest = cols.reduce((a, b) => (b.p < a.p ? b : a));
      cols = cols.filter((c) => c !== lowest);
    }
    return { shown: cols, dropped: all.filter((c) => !cols.includes(c)).map((c) => c.id) };
  }, [width, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

const track = (c: ColDef, w: number | undefined) =>
  w ? `${w}px` : c.flex ? `minmax(var(${c.min}), ${c.flex}fr)` : c.span ? `calc(var(${c.w}) * ${c.span})` : `var(${c.w})`;

function useRowHeight() {
  const { density } = usePrefs();
  return useMemo(() => cssPx("--row-track"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Songs › Grouped album header: cover (art.sm) with space.150 above and below. */
function useHeadHeight() {
  const { density } = usePrefs();
  return useMemo(() => cssPx("--art-sm") + 2 * cssPx("--space-150"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- selection: explicit ids, or "all in view minus exceptions" ----------
interface Selection {
  all: boolean;
  ids: Set<number>;
}
const EMPTY_SEL: Selection = { all: false, ids: new Set() };
const isSelected = (s: Selection, id: number) => (s.all ? !s.ids.has(id) : s.ids.has(id));

const nf = new Intl.NumberFormat("en");

interface Props {
  /** history entry: scroll, filter and focused row are restored from it (Back / Forward) */
  entry: NavEntry;
  scrollRef: RefObject<HTMLElement | null>;
  /** Browse › Songs (CR-03) or a genre / decade page's Songs view (CR-10). The 1.0 All Music route opens Browse › Songs. */
  songs: SongsMode;
}

export interface SongsMode {
  /** page header (R1), above the command bar */
  header: ReactNode;
  /** command bar slots the page owns (R1): tabs and the Quality dropdown */
  tabs?: ReactNode;
  quality?: ReactNode;
  /** under the command bar (scan banner) */
  after?: ReactNode;
  /** command bar fit key from the page (tab, language) */
  fitKey?: string;
  labelGroup?: string;
  /** the bar stays pinned (Browse) */
  sticky?: boolean;
  narrow: Narrow;
  grouped: boolean;
  groupSort: { key: GroupedSortKey; dir: SortDir };
  onGrouped: (on: boolean) => void;
  onGroupSort: (s: { key: GroupedSortKey; dir: SortDir }) => void;
  onFilter: (filter: string) => void;
  /** genre / decade page (CR-10): the narrowing is the page, not a filter; counts are of its tracks */
  scopeTotal?: number;
  /** a quality chip with no tracks (CR-13): replaces the list */
  chipEmpty?: ReactNode;
  /** queue name */
  label: string;
}

export function AllMusic({ entry, scrollRef, songs }: Props) {
  const client = library();
  const viewState = useAllMusicView();
  const cfg = viewState.current;
  const grouped = !!songs?.grouped;
  const gKey = songs?.groupSort.key;
  const gDir = songs?.groupSort.dir;
  const sort: SortSpec = useMemo(() => (grouped && gKey && gDir ? { key: gKey, dir: gDir } : cfg.sort), [grouped, gKey, gDir, cfg.sort]);
  const narrowKey = songs ? JSON.stringify(songs.narrow) : "";
  const [filter, setFilter] = useState(entry.filter ?? "");
  const restored = useRef(!entry.scrollTop);
  const [view, setView] = useState<ViewInfo | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [sel, setSel] = useState<Selection>(EMPTY_SEL);
  const selRef = useRef(sel);
  selRef.current = sel;
  const [focusIndex, setFocusIndexState] = useState(-1);
  // Mirror in a ref so key repeats that arrive before a re-render still move from the latest row.
  const focusRef = useRef(-1);
  /** where the focused row was when it left the list: arrow keys go on from there */
  const lost = useRef(-1);
  const setFocusIndex = (i: number) => {
    focusRef.current = i;
    if (i >= 0) lost.current = -1;
    setFocusIndexState(i);
  };
  const anchor = useRef(-1);
  const filterRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // live width while dragging a column edge (committed on release)
  const [dragW, setDragW] = useState<{ id: ColId; w: number } | null>(null);
  const widths = dragW ? { ...cfg.widths, [dragW.id]: dragW.w } : cfg.widths;
  const { shown: cols, dropped } = useColumns(tableRef, cfg.cols, widths);
  const rangesRef = useRef<RangeStore | null>(null);
  const rowH = useRowHeight();

  // Re-render when a block of rows arrives.
  useSyncExternalStore(client.subscribe, client.getVersion);

  // Query on sort / filter change, and again whenever the library changes (scan progress, rescan).
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const hideUnavailable = useHideUnavailable();
  useFavVersion(); // favorite marks re-render the rows
  useEffect(() => {
    let live = true;
    let marks: number[] = [];
    void client.ready.then(() =>
      // The block at the current scroll position comes back with the view (one round trip).
      client.query({ sort, filter, hideUnavailable, grouped, narrow: songs.narrow }, restored.current ? (rangesRef.current?.get().first ?? 0) : Math.floor((entry.scrollTop ?? 0) / rowH), () => (marks = viewRef.current ? [focusRef.current, anchor.current] : [])).then((v) => {
        if (!live || !v) return;
        setView(v);
        // the focused row and the Shift anchor stay on their tracks (H1), unless the user moved on meanwhile
        if (v.marks && marks[0] === focusRef.current && marks[1] === anchor.current) {
          if (marks[0] >= 0 && v.marks[0] < 0) lost.current = marks[0];
          setFocusIndex(v.marks[0]);
          anchor.current = v.marks[1];
        }
      }),
    );
    return () => {
      live = false;
    };
  }, [client, sort, filter, hideUnavailable, changed, grouped, narrowKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const firstFilter = useRef(true);
  useEffect(() => {
    saveEntry(entry, { filter });
    songs?.onFilter(filter);
    if (firstFilter.current) {
      // restored from history: keep the focused row
      firstFilter.current = false;
      if (entry.focus !== undefined && entry.focus >= 0) setFocusIndex(entry.focus);
      return;
    }
    setSel(EMPTY_SEL); // a new filter means a different list
    setFocusIndex(-1);
    anchor.current = lost.current = -1;
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => saveEntry(entry, { focus: focusIndex }), [entry, focusIndex]);

  // "all" is all of the list it was chosen in: another genre, quality or decade is another list
  const listKey = `${narrowKey}${hideUnavailable}`;
  const shownKey = useRef(listKey);
  useEffect(() => {
    if (shownKey.current !== listKey) setSel((s) => (s.all ? EMPTY_SEL : s));
    shownKey.current = listKey;
  }, [listKey]);
  // selected tracks that left the list are let go, so the count is what an action gets
  useEffect(() => {
    if (!view || !selRef.current.ids.size) return;
    let live = true;
    void client.ids(0, view.count).then((all) => {
      if (!live) return;
      const there = new Set(all);
      setSel((s) => ([...s.ids].every((id) => there.has(id)) ? s : { all: s.all, ids: new Set([...s.ids].filter((id) => there.has(id))) }));
    });
    return () => {
      live = false;
    };
  }, [client, view]);

  const count = view?.count ?? 0;
  // Songs › Grouped: album headers sit in the same virtual list, above the first track of each album
  const headH = useHeadHeight();
  const groups = grouped ? view?.groups : undefined;
  const groupAlbums = grouped ? view?.groupAlbums : undefined;
  const starts = useMemo(() => {
    const f = new Uint8Array(count);
    groups?.forEach((g) => (f[g] = 1));
    return f;
  }, [groups, count]);
  const layout = useMemo<GroupLayout | null>(() => {
    if (!groups?.length || !groupAlbums) return null;
    /** groups starting at or before track i */
    const before = (i: number) => {
      let lo = 0;
      let hi = groups.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (groups[m] <= i) lo = m + 1;
        else hi = m;
      }
      return lo;
    };
    return { headH, top: (i) => i * rowH + before(i) * headH, albumAt: (i) => (starts[i] ? groupAlbums[before(i) - 1] : -1) };
  }, [groups, groupAlbums, starts, rowH, headH]);
  const scrollMargin = useScrollMargin(listRef, scrollRef, [view !== null, cols.length]);
  // History restore: once the list has its height, scroll back to where this entry was.
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });

  // Scrolling does not re-render this component: the virtualizer reports to a small range store,
  // and only <RowsLayer> re-renders, and only when the range crosses a CHUNK boundary.
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  rangesRef.current = ranges;
  const virtualizer = useQuietVirtualizer(
    { count, getScrollElement: () => scrollRef.current, estimateSize: (i) => rowH + (starts[i] ? headH : 0), overscan: 12, scrollMargin },
    (v) => {
      const items = v.getVirtualItems();
      const first = items[0]?.index ?? 0;
      const last = items[items.length - 1]?.index ?? -1;
      client.ensure(first, last, v.options.count, v.scrollDirection);
      ranges.set(first, last, v.options.count);
      if (restored.current) saveEntry(entry, { scrollTop: scrollRef.current?.scrollTop ?? 0 });
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, headH, starts, virtualizer]);

  // Ctrl F focuses the filter.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        filterRef.current?.focus();
        filterRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onSort = (key: SortKey) => {
    if (songs && grouped) {
      // album columns keep the groups; any other column switches to Flat (CR-03)
      const g: GroupedSortKey | null = key === "artist" ? "albumArtist" : key === "album" ? "album" : key === "year" ? "year" : null;
      if (g) return songs.onGroupSort({ key: g, dir: songs.groupSort.key === g ? (songs.groupSort.dir === 1 ? -1 : 1) : 1 });
      songs.onGrouped(false);
      return updateCurrent({ sort: { key, dir: 1 } });
    }
    updateCurrent({ sort: sort.key === key ? { key, dir: sort.dir === 1 ? -1 : 1 } : { key, dir: 1 } });
  };
  /** the column that shows the sort arrow (grouped album artist sorts show on Artist) */
  const arrowKey: SortKey = sort.key === "albumArtist" ? "artist" : sort.key;

  // ---------- column resize / fit / move ----------
  const setWidth = (id: ColId, w: number) => {
    const c = COL[id];
    updateCurrent({ widths: { ...cfg.widths, [id]: Math.round(Math.min(colMax(c), Math.max(colMin(c), w))) } });
  };
  const startResize = (e: React.PointerEvent<HTMLElement>, id: ColId) => {
    e.preventDefault();
    e.stopPropagation();
    const cell = e.currentTarget.parentElement!;
    const start = cell.getBoundingClientRect().width;
    const x0 = e.clientX;
    const sign = isRtl() ? -1 : 1;
    const c = COL[id];
    let w = start;
    const move = (ev: PointerEvent) => {
      w = Math.min(colMax(c), Math.max(colMin(c), start + (ev.clientX - x0) * sign));
      setDragW({ id, w: Math.round(w) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDragW(null);
      if (Math.round(w) !== Math.round(start)) setWidth(id, w);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  /** Double-click the edge: fit the widest rendered cell (and the header label). */
  const fitColumn = (id: ColId) => {
    const cells = tableRef.current?.querySelectorAll<HTMLElement>(`[data-col="${id}"]`) ?? [];
    let w = 0;
    cells.forEach((el) => {
      // the content's own width: let the cell size to max-content for one measurement
      const prev = el.style.inlineSize;
      el.style.inlineSize = "max-content";
      w = Math.max(w, el.getBoundingClientRect().width);
      el.style.inlineSize = prev;
    });
    if (w) setWidth(id, w + cssPx("--space-100"));
  };
  const moveColumn = (id: ColId, by: number) => {
    const list = [...cfg.cols];
    const i = list.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    updateCurrent({ cols: list });
  };
  const onHeaderKey = (e: KeyboardEvent<HTMLButtonElement>, id: ColId) => {
    if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    e.stopPropagation();
    const towardEnd = (e.key === "ArrowRight") !== isRtl();
    if (e.ctrlKey || e.metaKey) {
      moveColumn(id, towardEnd ? 1 : -1);
      requestAnimationFrame(() => tableRef.current?.querySelector<HTMLElement>(`[data-head="${id}"]`)?.focus());
    } else {
      const cur = e.currentTarget.parentElement!.getBoundingClientRect().width;
      setWidth(id, cur + (towardEnd ? 1 : -1) * cssPx("--space-400"));
    }
  };
  const dragCol = useRef<ColId | null>(null);
  const [colMenu, setColMenu] = useState<{ x: number; y: number } | null>(null);

  const selectRange = async (from: number, to: number, additive: boolean) => {
    const ids = await client.ids(Math.min(from, to), Math.max(from, to) + 1);
    setSel((s) => {
      const base = additive && !s.all ? new Set(s.ids) : new Set<number>();
      ids.forEach((id) => base.add(id));
      return { all: false, ids: base };
    });
  };

  const onRowClick = (e: MouseEvent, index: number, row: TrackRow | undefined) => {
    if (!row) return;
    gridRef.current?.focus({ preventScroll: true });
    setFocusIndex(index);
    if (e.shiftKey && anchor.current >= 0) return void selectRange(anchor.current, index, e.ctrlKey || e.metaKey);
    anchor.current = index;
    if (e.ctrlKey || e.metaKey) {
      setSel((s) => {
        const ids = new Set(s.ids);
        if (ids.has(row.id)) ids.delete(row.id);
        else ids.add(row.id);
        return { all: s.all, ids };
      });
    } else {
      setSel({ all: false, ids: new Set([row.id]) });
    }
  };

  const moveFocus = (to: number, extend: boolean) => {
    if (!count) return;
    const i = Math.max(0, Math.min(count - 1, to));
    setFocusIndex(i);
    scrollToIndexUnder(virtualizer, i, "auto", (gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0) + barPad(listRef.current));
    if (extend && anchor.current >= 0) return void selectRange(anchor.current, i, false);
    anchor.current = i;
    const row = client.getRow(i);
    if (row) setSel({ all: false, ids: new Set([row.id]) });
    else void client.ids(i, i + 1).then((ids) => setSel({ all: false, ids: new Set(ids) }));
  };

  // Stable handler so memoized rows don't re-render on every parent render.
  const clickRef = useRef(onRowClick);
  clickRef.current = onRowClick;
  const stableClick = useCallback((e: MouseEvent, index: number, row: TrackRow) => clickRef.current(e, index, row), []);
  const [hoverIndex, setHoverIndex] = useState(-1);
  // Play within this list, in its current sort and filter order (the queue snapshots it)
  const labelRef = useRef(t("allMusic.title"));
  labelRef.current = songs?.label ?? t("allMusic.title");
  const playAt = useCallback((index: number) => {
    const v = viewRef.current;
    if (v && index >= 0 && player.available) void player.playView(v.viewId, index, labelRef.current);
  }, []);

  // ---------- row context menu (README order) · Properties · S-06 Locate… ----------
  const [ctx, setCtx] = useState<{ at: MenuAnchor; opener: HTMLElement | null; row: TrackRow; genres: GenreRef[]; /** the tracks it acts on, as when it was opened */ rows: TrackState[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const plMenu = useMenu();
  const countRef = useRef(count);
  countRef.current = count;
  /** Selected ids in list order (for Play N / queue actions). */
  const selectionIds = async (): Promise<number[]> => {
    const s = selRef.current;
    const all = await client.ids(0, countRef.current);
    return all.filter((id) => isSelected(s, id));
  };
  const openContext = (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => {
    // the selection when the row is part of it, else the row alone
    const targets = isSelected(selRef.current, row.id) && selectedCount > 1 ? selectionIds().then(trackStates) : Promise.resolve([row]);
    setSel((s) => (isSelected(s, row.id) ? s : { all: false, ids: new Set([row.id]) }));
    setFocusIndex(index);
    anchor.current = index;
    // Go to genre needs the track's genres as tagged (CR-12); one small lookup before the menu opens
    void Promise.all([trackGenres(row.id), targets]).then(([genres, rows]) => rows.length && setCtx({ at, opener: opener ?? gridRef.current, row, genres, rows }));
  };
  const ctxRef = useRef(openContext);
  ctxRef.current = openContext;
  const stableContext = useCallback(
    (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => ctxRef.current(at, opener, index, row),
    [],
  );
  const locate = async (row: TrackRow) => {
    const r = await locateTrack(row.id, t("missing.locateTitle", { title: row.title }), t("audio.files"), row.path);
    if (r === "outside") setNotice(t("missing.outsideSources"));
  };
  // drag a row (or the selection it belongs to) to a playlist or the queue
  const dragRef = useRef<(e: React.PointerEvent, index: number, row: TrackRow) => void>(() => {});
  dragRef.current = (e: React.PointerEvent, _index: number, row: TrackRow) => {
    if (!actions.available || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const many = isSelected(selRef.current, row.id) && selectedCount > 1;
    beginDrag(e, () => ({ kind: "tracks", label: many ? t("ctx.heading.many", { n: selectedCount }) : row.title, ids: () => (many ? selectionIds() : [row.id]) }));
  };
  const stableDrag = useCallback((e: React.PointerEvent, index: number, row: TrackRow) => dragRef.current(e, index, row), []);
  const locateRef = useRef(locate);
  locateRef.current = locate;
  const stableLocate = useCallback((row: TrackRow) => void locateRef.current(row), []);

  const contextEntries = (row: TrackRow, genres: GenreRef[], rows: TrackState[]): MenuEntry[] => {
    const ids = rows.map((r) => r.id);
    const n = ids.length;
    const single = n === 1;
    const live = actions.available;
    const sep = (id: string): MenuEntry => ({ kind: "separator", id });
    return [
      ...(single ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n }) } as MenuEntry]),
      ...(single && row.missing ? [{ id: "locate", label: t("missing.locate"), icon: "folder", disabled: !live, onSelect: () => void locate(row) } as MenuEntry, sep("s0")] : []),
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !player.available, onSelect: () => void player.add(ids, true) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !player.available, onSelect: () => void player.add(ids, false) },
      playlistMenuEntry(n, ids),
      ...rateMenuEntries(rows, { disabled: single && (row.missing || row.offline) }),
      sep("s1"),
      { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !single || !row.albumId, onSelect: () => row.albumId && navigate("album", { albumId: row.albumId }) },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !single || !row.artistId, onSelect: () => row.artistId && navigate("artist", { artistId: row.artistId }) },
      ...genreEntries(single ? genres : []),
      sep("s2"),
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !single || !live || row.missing, onSelect: () => void actions.reveal(row.id) },
      sep("s3"),
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !single || !live, onSelect: () => setPropsId(row.id) },
      ...removeMenuEntries(ids, row, n, () => setSel(EMPTY_SEL)),
    ];
  };

  /** F, 1–5 and 0: the selection when the focused row is part of it, else that row. After a new sort the row can be far
      from the screen and not loaded. */
  const keyTargets = async (i: number): Promise<TrackState[]> => {
    const row = client.getRow(i);
    const id = row?.id ?? (await client.ids(i, i + 1))[0];
    if (id === undefined) return [];
    if (selectedCount > 1 && isSelected(sel, id)) return trackStates(await selectionIds());
    return row ? [row] : trackStates([id]);
  };
  /** The selection bar: any track that is off turns them all on; otherwise all go off. */
  const favoriteSelection = () => void selectionIds().then(trackStates).then((items) => toggleFavorites("track", items));

  const pageRows = () => Math.max(1, ranges.get().last - ranges.get().first - 2 * 12);
  const onGridKey = (e: KeyboardEvent) => {
    const k = e.key;
    const focusIndex = focusRef.current;
    const step = (by: number) => moveFocus(stepFrom({ focus: focusIndex, lost: lost.current }, by), e.shiftKey);
    if (k === "ArrowDown") step(1);
    else if (k === "ArrowUp") step(-1);
    else if (k === "PageDown") step(pageRows());
    else if (k === "PageUp") step(-pageRows());
    else if (k === "Home") moveFocus(0, e.shiftKey);
    else if (k === "End") moveFocus(count - 1, e.shiftKey);
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "a") setSel({ all: true, ids: new Set() });
    else if (k === "Escape") setSel(EMPTY_SEL);
    else if (k === " ") {
      const row = client.getRow(focusIndex);
      if (!row) return;
      setSel((s) => {
        const ids = new Set(s.ids);
        if (ids.has(row.id)) ids.delete(row.id);
        else ids.add(row.id);
        return { all: s.all, ids };
      });
    } else if (k === "Enter") {
      playAt(focusIndex);
    } else if (ratingKey(e) !== null) {
      // 1–5 / 0 (G2 06): the selection when the focused row is part of it, else the focused row
      const n = ratingKey(e)!;
      if (focusIndex < 0 || !actions.available) return;
      void keyTargets(focusIndex).then((rows) => rateTargets(n, rows.length === 1 ? rows.filter((r) => !r.missing && !r.offline) : rows));
    } else if ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (focusIndex < 0 || !actions.available) return;
      void keyTargets(focusIndex).then((rows) => (rows.length ? toggleFavorites("track", rows) : undefined));
    } else if (k === "ContextMenu" || (k === "F10" && e.shiftKey)) {
      const row = client.getRow(focusIndex);
      const el = document.getElementById(`tm-row-${focusIndex}`);
      if (!row || !el) return;
      openContext({ rect: el.getBoundingClientRect(), align: "end" }, gridRef.current, focusIndex, row);
    } else return;
    e.preventDefault();
  };

  const scoped = songs?.scopeTotal !== undefined;
  const filtered = view !== null && (filter.trim() !== "" || (songs && !scoped ? songs.narrow.quality !== 0 || songs.narrow.genre !== undefined || songs.narrow.decade !== undefined : false));
  const template = ["var(--control-sm)", "minmax(var(--col-title-min), 2fr)", ...cols.map((c) => track(c, widths[c.id])), "var(--control-xs)", "var(--col-time-w)", "var(--control-md)"].join(" ");
  const tableStyle = { "--tm-cols": template } as CSSProperties;
  const colKey = cols.map((c) => c.id).join(",");
  const header: { key: SortKey | null; label: string; cls: string; col?: ColId }[] = [
    { key: null, label: t("col.index"), cls: "tm-num" },
    { key: "title", label: t("col.title"), cls: "" },
    ...cols.map((c) => ({ key: c.id as SortKey, label: t(c.label), cls: c.end ? "tm-end" : "", col: c.id })),
    { key: null, label: t("col.favorite"), cls: "tm-sr" },
    { key: "duration", label: t("col.duration"), cls: "tm-end" },
    { key: null, label: t("col.more"), cls: "tm-sr" },
  ];
  const selectedCount = sel.all ? count - sel.ids.size : sel.ids.size;

  return (
    <div className="page tm-page">
      {songs.header}
      <CommandBar
        label={t("allMusic.toolbar.label")}
        fitKey={songs.fitKey}
        labelGroup={songs.labelGroup}
        sticky={songs.sticky}
        tabs={songs.tabs}
        filter={<BarFilter ref={filterRef} value={filter} onChange={setFilter} placeholder={t("allMusic.filter.placeholder")} label={t("allMusic.filter.label")} />}
        count={
          view ? (
            <span data-filtered={filtered || undefined} aria-live="polite">
              {filtered ? t("allMusic.count.filtered", { shown: view.count, total: songs.scopeTotal ?? view.total }) : t("allMusic.count.all", { n: view.count })}
            </span>
          ) : null
        }
        quality={songs.quality}
        view={
          <ViewSegment
            label={t("browse.view.label")}
            value={grouped ? "grouped" : "flat"}
            options={[
              { value: "grouped", label: t("browse.view.grouped") },
              { value: "flat", label: t("browse.view.flat") },
            ]}
            onChange={(v) => songs.onGrouped(v === "grouped")}
          />
        }
        sort={
          <>
            {grouped ? <GroupedSortButton sort={songs.groupSort} onChange={songs.onGroupSort} /> : <SortButton sort={sort} />}
            <ColumnsButton cols={cfg.cols} dropped={dropped} />
          </>
        }
        replace={
          selectedCount > 1 ? (
            <div
              className="tm-selbar"
              role="group"
              aria-label={t("selection.label")}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.stopPropagation();
                setSel(EMPTY_SEL);
                gridRef.current?.focus({ preventScroll: true });
              }}
            >
              <span className="t-meta tm-selcount" aria-live="polite">{t("selection.count", { n: selectedCount })}</span>
              <Button variant="primary" icon="play" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.playIds(ids, 0, t("allMusic.title")))}>
                {t("selection.play", { n: selectedCount })}
              </Button>
              <Button variant="secondary" icon="pnext" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.add(ids, true))}>
                {t("ctx.playNext")}
              </Button>
              <Button variant="secondary" icon="addq" disabled={!player.available} onClick={() => void selectionIds().then((ids) => player.add(ids, false))}>
                {t("ctx.addToQueue")}
              </Button>
              <Button variant="secondary" icon="playlists" disabled={!actions.available} aria-haspopup="menu" onClick={(e) => plMenu.openFromButton(e.currentTarget)}>
                {t("ctx.addToPlaylist")}
              </Button>
              <SelectionFavorite sel={sel} count={selectedCount} states={() => selectionIds().then(trackStates)} disabled={!actions.available} onClick={() => favoriteSelection()} />
              <span className="tm-spacer" />
              <IconButton icon="close" size="sm" label={t("selection.clear")} aria-keyshortcuts="Escape" onClick={() => setSel(EMPTY_SEL)} />
            </div>
          ) : undefined
        }
      />
      {plMenu.state && selectedCount > 1 ? (
        <Menu
          entries={(playlistMenuEntry(selectedCount, selectionIds) as MenuItem).submenu!}
          anchor={plMenu.state.anchor}
          label={t("ctx.addToPlaylist")}
          onClose={plMenu.close}
          returnFocus={plMenu.state.opener}
        />
      ) : null}
      {songs.after}

      <div ref={tableRef} className="tm-table" style={tableStyle}>
        <div
          ref={gridRef}
          className="tm-grid"
          role="grid"
          aria-label={t("allMusic.grid.label")}
          aria-rowcount={count + 1}
          aria-multiselectable
          aria-activedescendant={focusIndex >= 0 ? `tm-row-${focusIndex}` : undefined}
          tabIndex={0}
          onKeyDown={onGridKey}
          onFocus={() => focusIndex < 0 && count && setFocusIndex(ranges.get().first)}
        >
          <div
            className="tm-head"
            role="row"
            aria-rowindex={1}
            onContextMenu={(e) => {
              e.preventDefault();
              setColMenu({ x: e.clientX, y: e.clientY });
            }}
          >
            {header.map((h) =>
              h.key ? (
                <div
                  key={h.key}
                  role="columnheader"
                  className={`tm-hcell ${h.cls}`}
                  data-col={h.col}
                  aria-sort={arrowKey === h.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                  onDragOver={h.col ? (e) => dragCol.current && dragCol.current !== h.col && e.preventDefault() : undefined}
                  onDrop={
                    h.col
                      ? () => {
                          const from = dragCol.current;
                          dragCol.current = null;
                          if (!from || from === h.col) return;
                          const list = cfg.cols.filter((c) => c !== from);
                          list.splice(list.indexOf(h.col!), 0, from);
                          updateCurrent({ cols: list });
                        }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="tm-sort t-label"
                    data-head={h.col}
                    title={h.col ? `${t("columns.hint.mouse")} · ${t("columns.hint.keyboard")}` : undefined}
                    draggable={!!h.col}
                    onDragStart={h.col ? () => (dragCol.current = h.col!) : undefined}
                    onDragEnd={() => (dragCol.current = null)}
                    onKeyDown={h.col ? (e) => onHeaderKey(e, h.col!) : undefined}
                    onClick={() => onSort(h.key!)}
                  >
                    <span>{h.label}</span>
                    {arrowKey === h.key ? <Icon name="down" size="xs" className={sort.dir === 1 ? "tm-asc" : undefined} /> : null}
                  </button>
                  {h.col ? (
                    <span
                      className="tm-resize"
                      aria-hidden
                      onPointerDown={(e) => startResize(e, h.col!)}
                      onDoubleClick={() => fitColumn(h.col!)}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : null}
                </div>
              ) : (
                <div key={h.label} role="columnheader" className={`tm-hcell t-label ${h.cls}`}>
                  {h.cls === "tm-sr" ? <span className="tm-sr-only">{h.label}</span> : h.label}
                </div>
              ),
            )}
          </div>

          {view && count === 0 && songs?.chipEmpty && !filter.trim() ? (
            <div className="tm-empty" role="row">
              <div role="gridcell">{songs.chipEmpty}</div>
            </div>
          ) : view && count === 0 && (filter.trim() || hideUnavailable) ? (
            <div className="tm-empty" role="row">
              <div role="gridcell">
                {filter.trim() ? (
                  <>
                    <p className="t-heading">{t("allMusic.empty.noMatch.title")}</p>
                    <p className="t-body tm-empty-note">
                      {t(hideUnavailable ? "allMusic.empty.noMatch.bodyHidden" : "allMusic.empty.noMatch.body", { query: filter.trim() })}
                    </p>
                    <Button variant="secondary" icon="search" onClick={() => openSearch(filter.trim())}>
                      {t("allMusic.empty.searchAll")}
                    </Button>
                  </>
                ) : (
                  <>
                    <p className="t-heading">{t("allMusic.empty.allHidden.title")}</p>
                    <p className="t-body tm-empty-note">{t("allMusic.empty.allHidden.body")}</p>
                  </>
                )}
              </div>
            </div>
          ) : null}

          <div ref={listRef} className="tm-list" style={{ blockSize: virtualizer.getTotalSize() }}>
            <RowsLayer
              ranges={ranges}
              hasView={view !== null}
              rowH={rowH}
              layout={layout}
              sel={sel}
              focusIndex={focusIndex}
              hoverIndex={hoverIndex}
              cols={colKey}
              onRowClick={stableClick}
              onHover={setHoverIndex}
              onPlay={playAt}
              onContext={stableContext}
              onDragRow={stableDrag}
              onLocate={stableLocate}
            />
          </div>
        </div>
      </div>

      {ctx ? (
        <Menu
          entries={contextEntries(ctx.row, ctx.genres, ctx.rows)}
          anchor={ctx.at}
          label={t("ctx.label", { name: ctx.row.title })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {colMenu ? (
        <Menu entries={columnsEntries(cfg.cols, dropped)} anchor={colMenu} label={t("columns.button")} onClose={() => setColMenu(null)} returnFocus={gridRef.current} />
      ) : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
      {notice ? (
        <Dialog
          title={t("missing.locate")}
          onClose={() => setNotice(null)}
          actions={<Button variant="primary" onClick={() => setNotice(null)} data-autofocus>{t("action.close")}</Button>}
        >
          <p className="t-body">{notice}</p>
        </Dialog>
      ) : null}
    </div>
  );
}

// ---------- scroll plumbing (ui/quiet-virtual.ts) ----------
const CHUNK = 8;

/** Songs › Grouped: where track i sits, and the album whose header starts at i (-1 when none). */
interface GroupLayout {
  headH: number;
  top: (i: number) => number;
  albumAt: (i: number) => number;
}

interface RowsLayerProps {
  ranges: RangeStore;
  hasView: boolean;
  rowH: number;
  layout: GroupLayout | null;
  sel: Selection;
  focusIndex: number;
  hoverIndex: number;
  cols: string;
  onRowClick: (e: MouseEvent, index: number, row: TrackRow) => void;
  onHover: (index: number) => void;
  onPlay: (index: number) => void;
  onContext: ContextFn;
  onDragRow: (e: React.PointerEvent, index: number, row: TrackRow) => void;
  onLocate: (row: TrackRow) => void;
}
type ContextFn = (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => void;

/** The only part that re-renders while scrolling (on CHUNK boundaries) or when rows arrive. */
function RowsLayer({ ranges, hasView, rowH, layout, sel, focusIndex, hoverIndex, cols, onRowClick, onHover, onPlay, onContext, onDragRow, onLocate }: RowsLayerProps) {
  const client = library();
  const playing = usePlaying();
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  useSyncExternalStore(client.subscribe, client.getVersion);

  // S-04: placeholders turn into skeletons only after 300 ms.
  let missingVisible = !hasView;
  for (let i = r.first; i <= r.last && !missingVisible; i++) if (!client.getRow(i)) missingVisible = true;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!missingVisible) return setLate(false);
    const t = window.setTimeout(() => setLate(true), 300);
    return () => window.clearTimeout(t);
  }, [missingVisible]);

  // album heads for the groups in range
  useEffect(() => {
    if (!layout) return;
    const want: number[] = [];
    for (let i = r.from; i <= r.to; i++) {
      const a = layout.albumAt(i);
      if (a > 0) want.push(a);
    }
    albumHeads.want(want);
  }, [layout, r.from, r.to]);

  if (!hasView) return late ? <>{Array.from({ length: 12 }, (_, i) => <SkeletonRow key={i} top={i * rowH} />)}</> : null;
  const out = [];
  for (let i = r.from; i <= r.to; i++) {
    const row = client.getRow(i);
    const top = layout ? layout.top(i) : i * rowH;
    const album = layout ? layout.albumAt(i) : -1;
    if (album >= 0) out.push(<GroupHead key={`h${i}`} albumId={album} top={top - layout!.headH} />);
    if (!row) {
      out.push(late ? <SkeletonRow key={i} top={top} /> : <div key={i} className="tm-row" style={{ translate: `0 ${top}px` }} role="row" aria-rowindex={i + 2} aria-busy />);
      continue;
    }
    out.push(
      <Row
        key={i}
        index={i}
        row={row}
        top={top}
        selected={isSelected(sel, row.id)}
        focused={i === focusIndex}
        hovered={i === hoverIndex}
        cols={cols}
        playing={row.id === playing.id && playing.state !== "stopped" ? playing.state : undefined}
        onRowClick={onRowClick}
        onHover={onHover}
        onPlay={onPlay}
        onContext={onContext}
        onDragRow={onDragRow}
        onLocate={onLocate}
      />,
    );
  }
  return <>{out}</>;
}

interface RowProps {
  index: number;
  row: TrackRow;
  top: number;
  selected: boolean;
  focused: boolean;
  hovered: boolean;
  /** Visible optional columns, comma-joined (a string keeps memo comparison cheap). */
  cols: string;
  /** this row's track is the one playing / paused */
  playing?: "playing" | "paused";
  onRowClick: (e: MouseEvent, index: number, row: TrackRow) => void;
  onHover: (index: number) => void;
  onPlay: (index: number) => void;
  onContext: ContextFn;
  onDragRow: (e: React.PointerEvent, index: number, row: TrackRow) => void;
  onLocate: (row: TrackRow) => void;
}

/** XC-TrackRow (library context). Memoized: while scrolling only rows that enter the viewport render.
    The play and ⋯ buttons are only mounted on the hovered / focused row (⋯ also on selected rows). */
const Row = memo(function Row({ index, row, top, selected, focused, hovered, cols, playing, onRowClick, onHover, onPlay, onContext, onDragRow, onLocate }: RowProps) {
  const playable = !row.missing && !row.unsupported && !row.offline;
  const show = cols ? cols.split(",") : [];
  const active = hovered || focused;
  return (
    <div
      id={`tm-row-${index}`}
      className="tm-row"
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      aria-label={row.missing ? t("row.aria.missing", { title: row.title }) : row.unsupported ? t("row.aria.unsupported", { title: row.title }) : row.offline ? t("row.aria.offline", { title: row.title }) : undefined}
      data-focused={focused || undefined}
      data-missing={row.missing || undefined}
      data-unavailable={row.unsupported || row.offline || undefined}
      data-playing={playing}
      data-box="track"
      onDoubleClick={() => playable && onPlay(index)}
      style={{ translate: `0 ${top}px` }}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()}
      onClick={(e) => onRowClick(e, index, row)}
      onPointerEnter={() => onHover(index)}
      onPointerDown={(e) => onDragRow(e, index, row)}
      onPointerLeave={() => onHover(-1)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContext({ x: e.clientX, y: e.clientY }, null, index, row);
      }}
    >
      <div role="gridcell" className="tm-lead">
        <BoxArt shape="row" active={active} playable={playable} play={() => onPlay(index)} label={active ? t("row.play", { title: row.title }) : ""}>
          <span className="t-tech tm-index">{nf.format(index + 1)}</span>
        </BoxArt>
      </div>
      <div role="gridcell" className="tm-title">
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        {row.offline ? <Icon name="drive" size="sm" className="tm-drive" label={t("row.offline")} /> : null}
        <span className="t-body meta tm-text box-title" dir="auto">{row.title}</span>
        {playing ? <EqBars paused={playing === "paused"} /> : null}
        {row.missing ? <span className="t-meta tm-state-note">{t("missing.fileNotFound")}</span> : null}
        {row.missing && active ? (
          <button
            type="button"
            className="tm-locate t-meta"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onLocate(row);
            }}
          >
            {t("missing.locate")}
          </button>
        ) : null}
      </div>
      {show.map((id) => (
        <Cell key={id} id={id as ColId} row={row} active={active} />
      ))}
      <RowFavorite row={row} active={active} />
      <div role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div>
      <div role="gridcell" className="tm-more">
        {active || selected ? <IconButton
            icon="more"
            label={t("ctx.label", { name: row.title })}
            size="xs"
            tabIndex={-1}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              onContext({ rect: e.currentTarget.getBoundingClientRect(), align: "end" }, e.currentTarget, index, row);
            }}
          /> : null}
      </div>
    </div>
  );
});

const basename = (p: string) => p.slice(Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")) + 1);

/** One optional cell. Only metadata the library has is shown; empty cells stay blank. */
function Cell({ id, row, active }: { id: ColId; row: TrackRow; active: boolean }) {
  const text = (v: string | undefined, cls = "t-body meta tm-text tm-sub") => (
    <div role="gridcell" data-col={id} className={cls} dir="auto">
      {v ?? ""}
    </div>
  );
  const tech = (v: string | undefined) => (
    <div role="gridcell" data-col={id} className={`t-tech tm-sub tm-text ${COL[id].end ? "tm-end" : ""}`}>
      <span dir="ltr">{v ?? ""}</span>
    </div>
  );
  switch (id) {
    case "artist":
      return text(row.artist);
    case "album":
      return text(row.album);
    case "genre":
      return text(row.genre);
    case "year":
      return tech(row.year ? String(row.year) : undefined);
    case "format":
      return (
        <div role="gridcell" data-col={id}>
          {row.unsupported ? (
            <span className="tm-badge tm-badge-warn t-badge">{row.format ? t("row.cantPlayFormat", { format: row.format }) : t("row.cantPlay")}</span>
          ) : row.format ? (
            <span className="tm-badge t-badge" dir="ltr">{row.format}</span>
          ) : null}
        </div>
      );
    case "bitrate":
      return tech(row.bitrate ? formatKbps(row.bitrate) : undefined);
    case "sampleRate":
      return tech(row.sampleRate ? formatKhz(row.sampleRate) : undefined);
    case "plays":
      return tech(row.plays ? num(row.plays) : undefined);
    case "added":
      return tech(row.addedAt ? formatDate(row.addedAt) : undefined);
    case "lastPlayed":
      return tech(row.lastPlayed ? formatDate(row.lastPlayed) : undefined);
    case "filename":
      return text(row.path ? basename(row.path) : undefined);
    case "path":
      return tech(row.path);
    case "size":
      return tech(row.size ? formatSize(row.size) : undefined);
    case "rating":
      return <RowRating row={row} active={active} />;
  }
}

/** Rating cell (G2 06): stars when rated; an unrated cell stays empty until the row is hovered or focused. */
function RowRating({ row, active }: { row: TrackRow; active: boolean }) {
  const value = useRating(row.id, row.rating);
  const off = !actions.available || row.missing || !!row.offline;
  return (
    <div role="gridcell" data-col="rating" className="tm-rating">
      {value || active ? <RatingStars value={value} tabIndex={-1} disabled={off} reason={t("rating.unavailable")} onSet={(v) => void setRating([row.id], v)} /> : null}
    </div>
  );
}

function SkeletonRow({ top }: { top: number }) {
  return (
    <div className="tm-row tm-skeleton" style={{ translate: `0 ${top}px` }} aria-hidden>
      <span />
      <span className="tm-bone" />
      <span className="tm-bone tm-bone-short" />
    </div>
  );
}

/** XC-Favorite inline: on = state.favorite, always shown; off appears on the hovered / focused row only. */
function RowFavorite({ row, active }: { row: TrackRow; active: boolean }) {
  const on = useFav("track", row.id, row.favorite);
  return (
    <div role="gridcell" className="tm-fav" data-on={on || undefined}>
      {on || active ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
    </div>
  );
}

/** Selection bar: "Add N to Favorites", or "Remove N" when every loaded selected row already is one. */
function SelectionFavorite({ sel, count, states, disabled, onClick }: { sel: Selection; count: number; /** every selected track, from Rust */ states: () => Promise<TrackState[]>; disabled: boolean; onClick: () => void }) {
  const favVersion = useFavVersion();
  const [allOn, setAllOn] = useState(false);
  useEffect(() => {
    let live = true;
    void allLoved(count, library().loaded().filter((r) => isSelected(sel, r.id)), (r) => isFav("track", r.id, r.favorite), states).then((on) => live && setAllOn(on));
    return () => {
      live = false;
    };
  }, [sel, count, favVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Button variant="secondary" icon={allOn ? "heartf" : "heart"} disabled={disabled} aria-keyshortcuts="F" onClick={onClick}>
      {t(allOn ? "selection.favorite.off" : "selection.favorite.on", { n: count })}
    </Button>
  );
}
