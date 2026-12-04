// Albums (screen 03 / 04): directory header (count, Sort · Format · Source) → card grid (fluid, min 152),
// virtualized by row, with the inline preview as its own row under the clicked card's row → A–Z / decade rail
// on the inline-end edge (hidden below 1100). Grid only in v1: the Grid / List / Split switch is hidden.
import { RAIL_LETTERS } from "../../library/rail";
import { pinMenuEntry } from "../../library/pins";
import { actions } from "../../library/actions";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { useFavVersion } from "../../library/collections";
import type { Virtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from "react";
import { albums, useArtVersion, type AlbumRow, type AlbumSortKey, type AlbumView, type FormatFilter } from "../../library/albums";
import { library } from "../../library/client";
import { useLibraryStatus } from "../../library/status";
import { t, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs } from "../../prefs/prefs";
import { useBreakpoint } from "../../shell/breakpoints";
import { navigate, saveEntry, type AlbumGridPosition, type NavEntry } from "../../shell/nav";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { ToolButton } from "../TableControls";
import { createRangeStore, useQuietVirtualizer, type RangeStore } from "../../ui/quiet-virtual";
import { CardRow, type CardHandlers } from "./AlbumCard";
import { playAlbum } from "./AlbumActions";
import { AlbumPreview } from "./AlbumPreview";
import "./albums.css";

const BLOCK = 120;
const SETTLE_MS = 600;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const isRtl = () => document.documentElement.dir === "rtl";

const SORTS: { key: AlbumSortKey; label: MessageKey }[] = [
  { key: "artist", label: "albums.sort.artist" },
  { key: "title", label: "albums.sort.title" },
  { key: "year", label: "albums.sort.year" },
  { key: "added", label: "albums.sort.added" },
  { key: "lastPlayed", label: "albums.sort.lastPlayed" },
  { key: "plays", label: "albums.sort.plays" },
];
const FORMATS: { key: FormatFilter; label: MessageKey }[] = [
  { key: "all", label: "albums.format.all" },
  { key: "flac", label: "albums.format.flac" },
  { key: "hiRes", label: "albums.format.hiRes" },
  { key: "lossy", label: "albums.format.lossy" },
];

export function AlbumsPage({ entry, scrollRef, scope }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null>; scope?: "favorites" }) {
  const client = library();
  const prefs = usePrefs();
  const { mode } = useBreakpoint();
  const status = useLibraryStatus();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const favKey = scope ? favVersion : 0;
  const artVersion = useArtVersion();
  const [view, setView] = useState<AlbumView | null>(null);
  const blocks = useRef(new Map<number, AlbumRow[]>());
  const pending = useRef(new Set<number>());
  const [, bump] = useState(0);
  const [expanded, setExpanded] = useState<{ id: number; index: number } | null>(null);
  const [focus, setFocus] = useState(entry.focus ?? 0);
  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const restore = useRef<{ top: number; anchor: AlbumGridPosition["anchor"] } | null>(null);
  // The grid is first laid out before the scrollbar exists, so its width (and column count) changes once more right after
  // a restore. Until that settles, or the user takes over, the saved position stays the target and is not overwritten.
  const settle = useRef<{ top: number; anchor: AlbumGridPosition["anchor"]; until: number } | null>(null);
  const settling = () => settle.current !== null && performance.now() < settle.current.until;

  // ---------- data ----------
  useEffect(() => {
    let live = true;
    void client.ready.then(async () => {
      while (live) {
        const saved = entry.albumGrid;
        const locate: [number | null, number | null] = [saved?.anchor?.id ?? null, saved?.preview?.id ?? null];
        const v = scope
          ? await albums.favoritesQuery(prefs.albumsSort, prefs.albumsDir, 0, BLOCK, locate)
          : await albums.query(prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, 0, BLOCK, locate);
        if (!live) return;
        const latest = entry.albumGrid;
        // A scroll or a preview click can move the anchor while a new view is being prepared.
        if (locate[0] !== (latest?.anchor?.id ?? null) || locate[1] !== (latest?.preview?.id ?? null)) continue;
        const [anchorIndex, previewIndex] = v.positions;
        const anchor = latest?.anchor && anchorIndex !== null ? { ...latest.anchor, index: anchorIndex } : undefined;
        const preview = previewIndex !== null ? latest?.preview : undefined;
        restore.current = { top: entry.scrollTop ?? 0, anchor };
        saveEntry(entry, { albumGrid: { anchor, preview } });
        blocks.current = new Map([[0, v.rows]]);
        pending.current = new Set();
        setExpanded(preview && previewIndex !== null ? { id: preview.id, index: previewIndex } : null);
        setView(v);
        return;
      }
    });
    return () => {
      live = false;
    };
  }, [client, entry, prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, changed, scope, favKey]);
  const getAlbum = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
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

  // ---------- layout: fluid columns, min 152 (registry) ----------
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
  }, [entry]);
  const { cols, rowH } = useMemo(() => {
    const min = cssPx("--album-card-min");
    const gapX = cssPx("--space-300");
    const c = Math.max(1, Math.floor((width + gapX) / (min + gapX)));
    const cardW = width ? (width - gapX * (c - 1)) / c : min;
    // art + 6 + title line + 2 + meta line, then the row gap
    const text = cssPx("--space-150") + cssPx("--type-label-line") + cssPx("--space-050") + cssPx("--type-meta-line");
    return { cols: c, rowH: cardW + text + cssPx("--space-400") };
  }, [width]);
  const count = view?.count ?? 0;
  const rows = Math.ceil(count / cols);
  const previewRow = expanded ? Math.floor(expanded.index / cols) : -1;
  // virtual items: card rows, plus one preview item after the expanded card's row
  const items = rows + (expanded ? 1 : 0);
  const isPreview = (i: number) => expanded !== null && i === previewRow + 1;
  const cardRowOf = (i: number) => (expanded !== null && i > previewRow + 1 ? i - 1 : i);
  const itemOfRow = (r: number) => (expanded !== null && r > previewRow ? r + 1 : r);

  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    if (gridRef.current) setScrollMargin(gridRef.current.offsetTop);
  }, [view !== null]);
  // Scrolling does not re-render this page: the virtualizer reports to a range store and only <GridLayer>
  // re-renders, when a row enters or leaves (same plumbing as All Music, R-01).
  const ranges = useMemo(() => createRangeStore(1), []);
  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const mapRef = useRef(cardRowOf);
  mapRef.current = cardRowOf;
  const total = useRef(0);
  const virtualizer = useQuietVirtualizer(
    {
      count: items,
      getScrollElement: () => scrollRef.current,
      estimateSize: (i) => (isPreview(i) ? entry.albumGrid?.preview?.height ?? rowH * 2.2 : rowH),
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
      if (v.getTotalSize() !== total.current) {
        total.current = v.getTotalSize(); // a preview was measured: positions moved
        ranges.touch();
      }
      if (vi.length) ensureRef.current(mapRef.current(first) * cols - cols, (mapRef.current(last) + 1) * cols - 1 + cols * 2);
      if (!view || restore.current || settling() || !scrollRef.current) return;
      const scrollTop = scrollRef.current.scrollTop;
      const item = scrollTop >= scrollMargin ? v.getVirtualItemForOffset(scrollTop) : undefined;
      const visiblePreview = item && isPreview(item.index) ? expanded : null;
      const index = visiblePreview?.index ?? (item ? cardRowOf(item.index) * cols : 0);
      const id = visiblePreview?.id ?? getAlbum(index)?.id;
      // An open preview that is in view is the anchor (it keeps its place when rows before it are added or removed and
      // the card rows regroup); otherwise the card row at the top of the viewport is.
      const pm = expanded ? v.getVirtualItems().find((i) => i.index === previewRow + 1) : undefined;
      const previewInView = !!pm && pm.start < scrollTop + scrollRef.current.clientHeight && pm.end > scrollTop;
      const anchor =
        pm && expanded && previewInView
          ? { id: expanded.id, index: expanded.index, offset: scrollTop - pm.start, preview: true }
          : item && id !== undefined
            ? { id, index, offset: scrollTop - item.start, preview: !!visiblePreview }
            : undefined;
      const height = expanded ? v.itemSizeCache.get(`p${expanded.id}`) ?? entry.albumGrid?.preview?.height : undefined;
      saveEntry(entry, { scrollTop, albumGrid: { anchor, preview: expanded ? { id: expanded.id, height } : undefined } });
    },
  );
  // A preview spanning the viewport keeps its top-relative offset as its tracks reflow.
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item) => item.end <= (scrollRef.current?.scrollTop ?? 0);
  // ---------- history: scroll and focus ----------
  useLayoutEffect(() => {
    const saved = restore.current;
    const el = scrollRef.current;
    if (!saved || !view || !width || !el || scrollMargin !== gridRef.current?.offsetTop) return;
    const anchor = saved.anchor;
    const index = anchor?.preview && anchor.id === expanded?.id ? previewRow + 1 : anchor ? itemOfRow(Math.floor(anchor.index / cols)) : null;
    const start = index === null ? undefined : virtualizer.getOffsetForIndex(index, "start")?.[0];
    el.scrollTop = start === undefined ? saved.top : start + (anchor?.offset ?? 0);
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

  // ---------- interaction ----------
  const changePreview = (next: typeof expanded) => {
    saveEntry(entry, { albumGrid: { anchor: entry.albumGrid?.anchor, preview: next ? { id: next.id } : undefined } });
    setExpanded(next);
  };
  const toggle = (index: number, a: AlbumRow) => changePreview(expanded?.id === a.id ? null : { id: a.id, index });
  const open = (a: AlbumRow) => navigate("album", { albumId: a.id });
  const focusCard = (i: number) => {
    const j = Math.max(0, Math.min(count - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(itemOfRow(Math.floor(j / cols)), { align: "auto" });
    pendingFocus.current = j; // focused once its card is rendered (after the scroll)
    bump((x) => x + 1);
  };
  const pendingFocus = useRef(-1);
  const jumpRef = useRef((_: number) => {});
  jumpRef.current = (index: number) => {
    virtualizer.scrollToIndex(itemOfRow(Math.floor(index / cols)), { align: "start" });
    setFocus(index);
  };
  const jump = useCallback((index: number) => jumpRef.current(index), []);
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".al-preview")) return; // the preview handles its own keys
    const fwd = isRtl() ? "ArrowLeft" : "ArrowRight";
    const back = isRtl() ? "ArrowRight" : "ArrowLeft";
    const a = getAlbum(focus);
    if (e.key === fwd) focusCard(focus + 1);
    else if (e.key === back) focusCard(focus - 1);
    else if (e.key === "ArrowDown") focusCard(focus + cols);
    else if (e.key === "ArrowUp") focusCard(focus - cols);
    else if (e.key === "Home") focusCard(0);
    else if (e.key === "End") focusCard(count - 1);
    else if (e.key === "Enter" && a) (e.ctrlKey || e.metaKey ? open(a) : toggle(focus, a));
    else if (e.key === "Escape" && expanded) changePreview(null);
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && view?.railKind === "letters") {
      // type a letter: jump to it (XC-AZRail keyboard)
      const k = e.key.toUpperCase();
      const hit = view.rail.find((r) => r.label === (/[A-Z]/.test(k) ? k : /[0-9]/.test(k) ? "#" : ""));
      if (!hit) return;
      virtualizer.scrollToIndex(itemOfRow(Math.floor(hit.index / cols)), { align: "start" });
      setFocus(hit.index);
      pendingFocus.current = hit.index;
    } else return;
    e.preventDefault();
  };
  // card context menu
  const [ctx, setCtx] = useState<{ x: number; y: number; a: AlbumRow; opener: HTMLElement } | null>(null);
  const ctxEntries = (a: AlbumRow): MenuEntry[] => {
    const off = a.offline;
    return [
      { id: "play", label: t("album.play"), icon: "play", disabled: off, onSelect: () => playAlbum(a, "play") },
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: off, onSelect: () => playAlbum(a, "next") },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: off, onSelect: () => playAlbum(a, "queue") },
      playlistMenuEntry(a.tracks, () => actions.groupIds("album", a.id), off),
      pinMenuEntry("album", a.id),
      { kind: "separator", id: "s" },
      { id: "open", label: t("album.open"), icon: "disc", shortcut: "Ctrl ↵", onSelect: () => open(a) },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !a.artistId, onSelect: () => a.artistId && navigate("artist", { artistId: a.artistId }) },
    ];
  };
  const onCard = useRef({ toggle, open, setCtx, setFocus, play: (a: AlbumRow) => playAlbum(a, "play") });
  onCard.current = { toggle, open, setCtx, setFocus, play: (a: AlbumRow) => playAlbum(a, "play") };

  // ---------- header ----------
  const sortMenu = useMenu();
  const fmtMenu = useMenu();
  const srcMenu = useMenu();
  const sortEntries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("albums.sort.heading") },
    ...SORTS.map((s): MenuEntry => ({ id: s.key, label: t(s.label), checked: prefs.albumsSort === s.key, onSelect: () => setPrefs({ albumsSort: s.key }) })),
    { kind: "separator", id: "s" },
    { id: "asc", label: t("sort.ascending"), checked: prefs.albumsDir === 1, onSelect: () => setPrefs({ albumsDir: 1 }) },
    { id: "desc", label: t("sort.descending"), checked: prefs.albumsDir === -1, onSelect: () => setPrefs({ albumsDir: -1 }) },
  ];
  const fmtEntries: MenuEntry[] = FORMATS.map((f) => ({ id: f.key, label: t(f.label), checked: prefs.albumsFormat === f.key, onSelect: () => setPrefs({ albumsFormat: f.key }) }));
  const srcEntries: MenuEntry[] = [
    { id: "all", label: t("albums.source.all"), checked: prefs.albumsSource === null, onSelect: () => setPrefs({ albumsSource: null }) },
    ...status.sources.map((s): MenuEntry => ({ id: String(s.id), label: s.path, checked: prefs.albumsSource === s.id, onSelect: () => setPrefs({ albumsSource: s.id }) })),
  ];
  const sourceName = status.sources.find((s) => s.id === prefs.albumsSource)?.path;
  const filtered = view !== null && view.count !== view.total;
  const showRail = mode !== "rail" && view !== null && view.railKind !== "none" && view.count > 0;

  return (
    <div className="page al-page-grid">
      {scope ? null : <header className="page-header">
        <h1 className="t-title-1">{t("albums.title")}</h1>
        {view ? (
          <span className="t-meta page-meta" data-filtered={filtered || undefined}>
            {filtered ? t("albums.metaFiltered", { shown: view.count, total: view.total }) : t("albums.meta", { n: view.total })}
          </span>
        ) : null}
        <div className="page-actions al-menus">
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state}>
            <span className="tm-tbtn-key">{t("sort.button")}</span>
            <span className="tm-tbtn-val">
              {t(SORTS.find((s) => s.key === prefs.albumsSort)!.label)} {prefs.albumsDir === 1 ? "↑" : "↓"}
            </span>
          </ToolButton>
          <ToolButton onOpen={(el) => fmtMenu.openFromButton(el, "end")} expanded={!!fmtMenu.state}>
            <span className="tm-tbtn-key">{t("albums.format.button")}</span>
            <span className="tm-tbtn-val">{prefs.albumsFormat === "all" ? t("albums.format.allShort") : t(FORMATS.find((f) => f.key === prefs.albumsFormat)!.label)}</span>
          </ToolButton>
          <ToolButton onOpen={(el) => srcMenu.openFromButton(el, "end")} expanded={!!srcMenu.state}>
            <span className="tm-tbtn-key">{t("albums.source.button")}</span>
            <span className="tm-tbtn-val al-src-val" dir="auto">{sourceName ?? t("albums.source.allShort")}</span>
          </ToolButton>
        </div>
      </header>}
      {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("sort.button")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      {fmtMenu.state ? <Menu entries={fmtEntries} anchor={fmtMenu.state.anchor} label={t("albums.format.button")} onClose={fmtMenu.close} returnFocus={fmtMenu.state.opener} /> : null}
      {srcMenu.state ? <Menu entries={srcEntries} anchor={srcMenu.state.anchor} label={t("albums.source.button")} onClose={srcMenu.close} returnFocus={srcMenu.state.opener} /> : null}

      <div className="al-body" data-rail={showRail || undefined}>
        {view && count === 0 ? (
          <div className="al-empty">
            <p className="t-heading">{t("albums.empty.title")}</p>
            {filtered || prefs.albumsFormat !== "all" || prefs.albumsSource !== null ? <p className="t-body tl-muted">{t("albums.empty.filtered")}</p> : null}
          </div>
        ) : null}
        <div
          ref={gridRef}
          className="al-grid"
          role="grid"
          aria-label={t("albums.grid.label")}
          aria-rowcount={rows}
          aria-colcount={cols}
          onKeyDown={onGridKey}
        >
          <GridLayer
            ranges={ranges}
            virtualizer={virtualizer}
            scrollMargin={scrollMargin}
            cols={cols}
            count={count}
            focus={focus}
            expanded={expanded}
            previewHeight={entry.albumGrid?.preview?.height}
            previewRow={previewRow}
            getAlbum={getAlbum}
            handlers={onCard}
            pendingFocus={pendingFocus}
            gridRef={gridRef}
            artVersion={artVersion}
            onClosePreview={() => {
              if (!expanded) return;
              const i = expanded.index;
              changePreview(null);
              focusCard(i);
            }}
          />
        </div>
        {showRail && view ? <Rail view={view} onJump={jump} /> : null}
      </div>
      {ctx ? <Menu entries={ctxEntries(ctx.a)} anchor={{ x: ctx.x, y: ctx.y }} label={t("ctx.label", { name: ctx.a.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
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
  expanded: { id: number; index: number } | null;
  previewHeight?: number;
  previewRow: number;
  getAlbum: (i: number) => AlbumRow | undefined;
  handlers: RefObject<CardHandlers>;
  pendingFocus: RefObject<number>;
  gridRef: RefObject<HTMLDivElement | null>;
  artVersion: number;
  onClosePreview: () => void;
}

/** The only part that re-renders while scrolling (when a row enters or leaves) or when albums arrive. */
function GridLayer({ ranges, virtualizer, scrollMargin, cols, count, focus, expanded, previewHeight, previewRow, getAlbum, handlers, pendingFocus, gridRef, artVersion, onClosePreview }: GridLayerProps) {
  useSyncExternalStore(ranges.subscribe, ranges.get);
  // keyboard focus waits until its card is rendered (after a scroll)
  useEffect(() => {
    if (pendingFocus.current < 0) return;
    const el = gridRef.current?.querySelector<HTMLElement>(`[data-album-index="${pendingFocus.current}"]:not(.al-card-skel)`);
    if (el) {
      pendingFocus.current = -1;
      el.focus({ preventScroll: true });
    }
  });
  const isPreview = (i: number) => expanded !== null && i === previewRow + 1;
  const cardRowOf = (i: number) => (expanded !== null && i > previewRow + 1 ? i - 1 : i);
  return (
    <>
      <div className="al-sizer" style={{ blockSize: virtualizer.getTotalSize() }} />
      {virtualizer.getVirtualItems().map((v) => {
        const top = v.start - scrollMargin;
        if (isPreview(v.index) && expanded) {
          return (
            <div key={v.key} ref={virtualizer.measureElement} data-index={v.index} role="row" className="al-vrow al-vrow-preview" style={{ translate: `0 ${top}px` }}>
              <div role="gridcell" aria-colspan={cols}>
                <AlbumPreview id={expanded.id} onClose={onClosePreview} previousRowHeight={previewHeight} />
              </div>
            </div>
          );
        }
        const r = cardRowOf(v.index);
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
            expandedId={expanded && expanded.index >= first && expanded.index < first + cols ? expanded.id : -1}
            handlers={handlers}
            artVersion={artVersion}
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
