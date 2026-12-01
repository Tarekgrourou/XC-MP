// All Music: XC-TableToolbar (filter + count) · sticky header · virtualized XC-TrackRow list over 100k rows.
// Deferred to Stage 5: View / Sort menus, column resize, selection bar, toolbar density segment, history restore.
import { Virtualizer, elementScroll, observeElementOffset, observeElementRect, type VirtualizerOptions } from "@tanstack/react-virtual";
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
import { ScanStrip } from "../shell/LibraryStates";
import type { SortKey, SortSpec, TrackRow } from "../library/types";
import { formatTime } from "../mock/library";
import { usePrefs } from "../prefs/prefs";
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import { Menu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { Dialog } from "../ui/Dialog";
import { actions } from "../library/actions";
import { t } from "../i18n";
import { PropertiesDialog } from "./PropertiesDialog";
import "./all-music.css";

// ---------- columns (dmp50-logic.js COLS / DEF.all, ordered per XC-TrackRow anatomy) ----------
type OptCol = "artist" | "album" | "year" | "format";
const OPTIONAL: { id: OptCol; label: string; p: number; track: string; min: string }[] = [
  { id: "artist", label: "Artist", p: 90, track: "minmax(var(--col-artist-min), 1.2fr)", min: "--col-artist-min" },
  { id: "album", label: "Album", p: 80, track: "minmax(var(--col-album-min), 1.2fr)", min: "--col-album-min" },
  { id: "year", label: "Year", p: 50, track: "var(--col-year-w)", min: "--col-year-w" },
  { id: "format", label: "Format", p: 70, track: "var(--col-format-w)", min: "--col-format-w" },
];
const FIXED_VARS = ["--control-sm", "--col-title-min", "--control-xs", "--col-time-w", "--control-md"];

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

/** Optional columns drop by priority (COLS.p) when the table is too narrow for their minimum widths. */
function useColumns(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return useMemo(() => {
    if (!width) return OPTIONAL;
    const gap = cssPx("--space-300");
    const pad = cssPx("--space-250") + cssPx("--space-100");
    let cols = [...OPTIONAL];
    const need = (c: typeof cols) =>
      pad + [...FIXED_VARS, ...c.map((x) => x.min)].reduce((s, v) => s + cssPx(v), 0) + gap * (FIXED_VARS.length + c.length - 1);
    while (cols.length && need(cols) > width) {
      const lowest = cols.reduce((a, b) => (b.p < a.p ? b : a));
      cols = cols.filter((c) => c !== lowest);
    }
    return cols;
  }, [width]);
}

function useRowHeight() {
  const { density } = usePrefs();
  return useMemo(() => cssPx("--row-track"), [density]); // eslint-disable-line react-hooks/exhaustive-deps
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
  scrollRef: RefObject<HTMLElement | null>;
  /** S-09 banner (rendered at the top of the page). */
  banner?: ReactNode;
}

export function AllMusic({ scrollRef, banner }: Props) {
  const client = library();
  const [sort, setSort] = useState<SortSpec>({ key: "artist", dir: 1 });
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<ViewInfo | null>(null);
  const [sel, setSel] = useState<Selection>(EMPTY_SEL);
  const [focusIndex, setFocusIndexState] = useState(-1);
  // Mirror in a ref so key repeats that arrive before a re-render still move from the latest row.
  const focusRef = useRef(-1);
  const setFocusIndex = (i: number) => {
    focusRef.current = i;
    setFocusIndexState(i);
  };
  const anchor = useRef(-1);
  const filterRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const cols = useColumns(tableRef);
  const rangesRef = useRef<RangeStore | null>(null);
  const rowH = useRowHeight();

  // Re-render when a block of rows arrives.
  useSyncExternalStore(client.subscribe, client.getVersion);

  // Query on sort / filter change, and again whenever the library changes (scan progress, rescan).
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const hideUnavailable = useHideUnavailable();
  useEffect(() => {
    let live = true;
    void client.ready.then(() =>
      // The block at the current scroll position comes back with the view (one round trip).
      client.query({ sort, filter, hideUnavailable }, rangesRef.current?.get().first ?? 0).then((v) => {
        if (live && v) setView(v);
      }),
    );
    return () => {
      live = false;
    };
  }, [client, sort, filter, hideUnavailable, changed]);
  useEffect(() => {
    setSel(EMPTY_SEL); // a new filter means a different list
    setFocusIndex(-1);
  }, [filter]);

  const count = view?.count ?? 0;
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    if (listRef.current) setScrollMargin(listRef.current.offsetTop);
  }, [view !== null, cols.length]);

  // Scrolling does not re-render this component: the virtualizer reports to a small range store,
  // and only <RowsLayer> re-renders, and only when the range crosses a CHUNK boundary.
  const ranges = useMemo(createRangeStore, []);
  rangesRef.current = ranges;
  const virtualizer = useQuietVirtualizer(
    { count, getScrollElement: () => scrollRef.current, estimateSize: () => rowH, overscan: 12, scrollMargin },
    (v) => {
      const items = v.getVirtualItems();
      const first = items[0]?.index ?? 0;
      const last = items[items.length - 1]?.index ?? -1;
      client.ensure(first, last, v.options.count, v.scrollDirection);
      ranges.set(first, last, v.options.count);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);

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

  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));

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
    virtualizer.scrollToIndex(i, { align: "auto" });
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
  const viewRef = useRef(view);
  viewRef.current = view;
  const playAt = useCallback((index: number) => {
    const v = viewRef.current;
    if (v && index >= 0 && player.available) void player.playView(v.viewId, index, "All Music");
  }, []);

  // ---------- row context menu (README order) · Properties · S-06 Locate… ----------
  const [ctx, setCtx] = useState<{ at: MenuAnchor; opener: HTMLElement | null; row: TrackRow } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  const countRef = useRef(count);
  countRef.current = count;
  /** The context menu acts on the selection when the row is part of it, else on the row alone. */
  const targetIds = async (row: TrackRow): Promise<number[]> => {
    const s = selRef.current;
    if (!isSelected(s, row.id)) return [row.id];
    if (!s.all) return [...s.ids];
    const all = await client.ids(0, countRef.current);
    return all.filter((id) => !s.ids.has(id));
  };
  const openContext = (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => {
    setSel((s) => (isSelected(s, row.id) ? s : { all: false, ids: new Set([row.id]) }));
    setFocusIndex(index);
    anchor.current = index;
    setCtx({ at, opener: opener ?? gridRef.current, row });
  };
  const ctxRef = useRef(openContext);
  ctxRef.current = openContext;
  const stableContext = useCallback(
    (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => ctxRef.current(at, opener, index, row),
    [],
  );
  const locate = async (row: TrackRow) => {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({
      title: t("missing.locateTitle", { title: row.title }),
      defaultPath: row.path ? row.path.replace(/[\\/][^\\/]*$/, "") : undefined,
      filters: [{ name: t("audio.files"), extensions: AUDIO_EXTENSIONS }],
    });
    if (typeof picked !== "string") return;
    try {
      await actions.relink(row.id, picked);
    } catch (e) {
      if (String(e).includes("outside-sources")) setNotice(t("missing.outsideSources"));
    }
  };
  const locateRef = useRef(locate);
  locateRef.current = locate;
  const stableLocate = useCallback((row: TrackRow) => void locateRef.current(row), []);

  const contextEntries = (row: TrackRow): MenuEntry[] => {
    const n = isSelected(sel, row.id) ? Math.max(1, selectedCount) : 1;
    const single = n === 1;
    const live = actions.available;
    const sep = (id: string): MenuEntry => ({ kind: "separator", id });
    return [
      ...(single ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n }) } as MenuEntry]),
      ...(single && row.missing ? [{ id: "locate", label: t("missing.locate"), icon: "folder", disabled: !live, onSelect: () => void locate(row) } as MenuEntry, sep("s0")] : []),
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !player.available, onSelect: () => void targetIds(row).then((ids) => player.add(ids, true)) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !player.available, onSelect: () => void targetIds(row).then((ids) => player.add(ids, false)) },
      { id: "playlist", label: t("ctx.addToPlaylist"), icon: "playlists", disabled: true, hint: t("later.playlists") },
      sep("s1"),
      { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: true, hint: t("later.pages") },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: true, hint: t("later.pages") },
      sep("s2"),
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !single || !live || row.missing, onSelect: () => void actions.reveal(row.id) },
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !single || !live, onSelect: () => setPropsId(row.id) },
    ];
  };

  const pageRows = () => Math.max(1, ranges.get().last - ranges.get().first - 2 * 12);
  const onGridKey = (e: KeyboardEvent) => {
    const k = e.key;
    const focusIndex = focusRef.current;
    if (k === "ArrowDown") moveFocus(focusIndex + 1, e.shiftKey);
    else if (k === "ArrowUp") moveFocus(focusIndex - 1, e.shiftKey);
    else if (k === "PageDown") moveFocus(focusIndex + pageRows(), e.shiftKey);
    else if (k === "PageUp") moveFocus(focusIndex - pageRows(), e.shiftKey);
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
    } else if (k === "ContextMenu" || (k === "F10" && e.shiftKey)) {
      const row = client.getRow(focusIndex);
      const el = document.getElementById(`tm-row-${focusIndex}`);
      if (!row || !el) return;
      openContext({ rect: el.getBoundingClientRect(), align: "end" }, gridRef.current, focusIndex, row);
    } else return;
    e.preventDefault();
  };

  const filtered = view !== null && filter.trim() !== "";
  const template = ["var(--control-sm)", "minmax(var(--col-title-min), 2fr)", ...cols.map((c) => c.track), "var(--control-xs)", "var(--col-time-w)", "var(--control-md)"].join(" ");
  const tableStyle = { "--tm-cols": template } as CSSProperties;
  const colKey = cols.map((c) => c.id).join(",");
  const header: { key: SortKey | null; label: string; cls: string; col?: OptCol }[] = [
    { key: null, label: "#", cls: "tm-num" },
    { key: "title", label: "Title", cls: "" },
    ...cols.map((c) => ({ key: c.id as SortKey, label: c.label, cls: c.id === "year" ? "tm-end" : "", col: c.id })),
    { key: null, label: "Favorite", cls: "tm-sr" },
    { key: "duration", label: "Time", cls: "tm-end" },
    { key: null, label: "More", cls: "tm-sr" },
  ];
  const selectedCount = sel.all ? count - sel.ids.size : sel.ids.size;

  return (
    <div className="page tm-page">
      {banner}
      <header className="page-header">
        <h1 className="t-title-1">All Music</h1>
        {view ? <span className="t-meta page-meta">{nf.format(view.total)} tracks</span> : null}
        <div className="page-actions">
          <Button variant="secondary" icon="shuffle" size="md">Shuffle</Button>
        </div>
      </header>

      <ScanStrip />

      <div className="tm-toolbar" role="toolbar" aria-label="All Music">
        <label className="tm-filter">
          <Icon name="filter" size="sm" />
          <input
            ref={filterRef}
            className="t-body"
            type="search"
            placeholder="Filter All Music"
            aria-label="Filter All Music"
            aria-keyshortcuts="Control+F"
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
        <span className="t-meta tm-count" data-filtered={filtered || undefined} aria-live="polite">
          {view
            ? filtered
              ? `Filtered · ${nf.format(view.count)} of ${nf.format(view.total)}`
              : `${nf.format(view.count)} tracks`
            : ""}
          {selectedCount > 1 ? ` · ${nf.format(selectedCount)} selected` : ""}
        </span>
      </div>

      <div ref={tableRef} className="tm-table" style={tableStyle}>
        <div
          ref={gridRef}
          className="tm-grid"
          role="grid"
          aria-label="All Music tracks"
          aria-rowcount={count + 1}
          aria-multiselectable
          aria-activedescendant={focusIndex >= 0 ? `tm-row-${focusIndex}` : undefined}
          tabIndex={0}
          onKeyDown={onGridKey}
          onFocus={() => focusIndex < 0 && count && setFocusIndex(ranges.get().first)}
        >
          <div className="tm-head" role="row" aria-rowindex={1}>
            {header.map((h) =>
              h.key ? (
                <div
                  key={h.label}
                  role="columnheader"
                  className={`tm-hcell ${h.cls}`}
                  aria-sort={sort.key === h.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                >
                  <button type="button" className="tm-sort t-caption" onClick={() => onSort(h.key!)}>
                    <span>{h.label}</span>
                    {sort.key === h.key ? <Icon name="down" size="xs" className={sort.dir === 1 ? "tm-asc" : undefined} /> : null}
                  </button>
                </div>
              ) : (
                <div key={h.label} role="columnheader" className={`tm-hcell t-caption ${h.cls}`}>
                  {h.cls === "tm-sr" ? <span className="tm-sr-only">{h.label}</span> : h.label}
                </div>
              ),
            )}
          </div>

          {view && count === 0 && (filter.trim() || hideUnavailable) ? (
            <div className="tm-empty" role="row">
              <div role="gridcell">
                {filter.trim() ? (
                  <>
                    <p className="t-heading">No matches</p>
                    <p className="t-body tm-empty-note">
                      No tracks in All Music match “<span dir="auto">{filter.trim()}</span>”{hideUnavailable ? " among available tracks" : ""}.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="t-heading">Nothing available</p>
                    <p className="t-body tm-empty-note">Every track here is on a disconnected source.</p>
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
              sel={sel}
              focusIndex={focusIndex}
              hoverIndex={hoverIndex}
              cols={colKey}
              onRowClick={stableClick}
              onHover={setHoverIndex}
              onPlay={playAt}
              onContext={stableContext}
              onLocate={stableLocate}
            />
          </div>
        </div>
      </div>

      {ctx ? (
        <Menu
          entries={contextEntries(ctx.row)}
          anchor={ctx.at}
          label={t("ctx.label", { name: ctx.row.title })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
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

/** Extensions offered by Locate… (formats the scanner reads). */
const AUDIO_EXTENSIONS = ["flac", "mp3", "m4a", "mp4", "aac", "wav", "aif", "aiff", "ogg", "oga"];

// ---------- scroll plumbing ----------
const CHUNK = 8;

interface Range {
  first: number;
  last: number;
  /** rendered range, widened to CHUNK boundaries */
  from: number;
  to: number;
}

function createRangeStore() {
  let r: Range = { first: 0, last: -1, from: 0, to: -1 };
  const listeners = new Set<() => void>();
  return {
    get: () => r,
    set(first: number, last: number, count: number) {
      const from = Math.max(0, Math.floor(first / CHUNK) * CHUNK);
      const to = Math.min(count - 1, Math.ceil((last + 1) / CHUNK) * CHUNK - 1);
      const renderChanged = from !== r.from || to !== r.to;
      r = renderChanged ? { first, last, from, to } : { ...r, first, last };
      if (renderChanged) listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}
type RangeStore = ReturnType<typeof createRangeStore>;

type QuietOptions = Pick<VirtualizerOptions<HTMLElement, Element>, "count" | "getScrollElement" | "estimateSize" | "overscan" | "scrollMargin">;

/** TanStack Virtual without useVirtualizer's re-render on every scroll event: changes go to `onRange`. */
function useQuietVirtualizer(options: QuietOptions, onRange: (v: Virtualizer<HTMLElement, Element>) => void) {
  const onRangeRef = useRef(onRange);
  onRangeRef.current = onRange;
  const [v] = useState(
    () =>
      new Virtualizer<HTMLElement, Element>({
        ...options,
        observeElementRect,
        observeElementOffset,
        scrollToFn: elementScroll,
        onChange: (inst) => onRangeRef.current(inst),
      }),
  );
  v.setOptions({ ...v.options, ...options, onChange: (inst) => onRangeRef.current(inst) });
  useLayoutEffect(() => v._didMount(), [v]);
  useLayoutEffect(() => {
    const cleanup = v._willUpdate();
    onRangeRef.current(v); // count / size / margin may have changed without a scroll
    return cleanup;
  });
  return v;
}

interface RowsLayerProps {
  ranges: RangeStore;
  hasView: boolean;
  rowH: number;
  sel: Selection;
  focusIndex: number;
  hoverIndex: number;
  cols: string;
  onRowClick: (e: MouseEvent, index: number, row: TrackRow) => void;
  onHover: (index: number) => void;
  onPlay: (index: number) => void;
  onContext: ContextFn;
  onLocate: (row: TrackRow) => void;
}
type ContextFn = (at: MenuAnchor, opener: HTMLElement | null, index: number, row: TrackRow) => void;

/** The only part that re-renders while scrolling (on CHUNK boundaries) or when rows arrive. */
function RowsLayer({ ranges, hasView, rowH, sel, focusIndex, hoverIndex, cols, onRowClick, onHover, onPlay, onContext, onLocate }: RowsLayerProps) {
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

  if (!hasView) return late ? <>{Array.from({ length: 12 }, (_, i) => <SkeletonRow key={i} top={i * rowH} />)}</> : null;
  const out = [];
  for (let i = r.from; i <= r.to; i++) {
    const row = client.getRow(i);
    const top = i * rowH;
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
  onLocate: (row: TrackRow) => void;
}

/** XC-TrackRow (library context). Memoized: while scrolling only rows that enter the viewport render.
    The play and ⋯ buttons are only mounted on the hovered / focused row (⋯ also on selected rows). */
const Row = memo(function Row({ index, row, top, selected, focused, hovered, cols, playing, onRowClick, onHover, onPlay, onContext, onLocate }: RowProps) {
  const playable = !row.missing && !row.unsupported && !row.offline;
  const show = cols.split(",");
  const active = hovered || focused;
  return (
    <div
      id={`tm-row-${index}`}
      className="tm-row"
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      aria-label={row.missing ? `${row.title}, file not found` : row.unsupported ? `${row.title}, can't play` : row.offline ? `${row.title}, source offline` : undefined}
      data-focused={focused || undefined}
      data-missing={row.missing || undefined}
      data-unavailable={row.unsupported || row.offline || undefined}
      data-playing={playing}
      onDoubleClick={() => playable && onPlay(index)}
      style={{ translate: `0 ${top}px` }}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()}
      onClick={(e) => onRowClick(e, index, row)}
      onPointerEnter={() => onHover(index)}
      onPointerLeave={() => onHover(-1)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContext({ x: e.clientX, y: e.clientY }, null, index, row);
      }}
    >
      <div role="gridcell" className="tm-lead">
        {active && playable && playing !== "playing" ? (
          <IconButton
            icon="play"
            label={`Play ${row.title}`}
            size="xs"
            look="solid-round"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              onPlay(index);
            }}
          />
        ) : playing === "playing" ? (
          <span className="eq-bars" role="img" aria-label="Playing">
            <span />
            <span />
            <span />
          </span>
        ) : playing === "paused" ? (
          <Icon name="pause" size="xs" className="tm-paused" label="Paused" />
        ) : (
          <span className="t-tech tm-index">{nf.format(index + 1)}</span>
        )}
      </div>
      <div role="gridcell" className="tm-title">
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label="File not found" /> : null}
        {row.offline ? <Icon name="drive" size="sm" className="tm-drive" label="Source offline" /> : null}
        <span className="t-body meta tm-text" dir="auto">{row.title}</span>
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
      {show.includes("artist") ? <div role="gridcell" className="t-body meta tm-text tm-sub" dir="auto">{row.artist}</div> : null}
      {show.includes("album") ? <div role="gridcell" className="t-body meta tm-text tm-sub" dir="auto">{row.album ?? ""}</div> : null}
      {show.includes("year") ? <div role="gridcell" className="t-tech tm-sub tm-end">{row.year ?? ""}</div> : null}
      {show.includes("format") ? (
        <div role="gridcell">
          {row.unsupported ? (
            <span className="tm-badge tm-badge-warn t-badge">Can’t play{row.format ? ` · ${row.format}` : ""}</span>
          ) : row.format ? (
            <span className="tm-badge t-badge" dir="ltr">{row.format}</span>
          ) : null}
        </div>
      ) : null}
      <div role="gridcell" className="tm-fav" data-on={row.favorite || undefined}>
        {row.favorite || active ? <Icon name={row.favorite ? "heartf" : "heart"} size="sm" label={row.favorite ? "Favorite" : undefined} /> : null}
      </div>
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

function SkeletonRow({ top }: { top: number }) {
  return (
    <div className="tm-row tm-skeleton" style={{ translate: `0 ${top}px` }} aria-hidden>
      <span />
      <span className="tm-bone" />
      <span className="tm-bone tm-bone-short" />
    </div>
  );
}
