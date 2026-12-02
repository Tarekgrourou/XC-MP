// Albums (screen 03 / 04): directory header (count, Sort · Format · Source) → card grid (fluid, min 152),
// virtualized by row, with the inline preview as its own row under the clicked card's row → A–Z / decade rail
// on the inline-end edge (hidden below 1100). Grid only in v1: the Grid / List / Split switch is hidden.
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
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { ToolButton } from "../TableControls";
import { createRangeStore, useQuietVirtualizer, type RangeStore } from "../../ui/quiet-virtual";
import { CardRow, type CardHandlers } from "./AlbumCard";
import { playAlbum } from "./AlbumActions";
import { AlbumPreview } from "./AlbumPreview";
import "./albums.css";

const BLOCK = 120;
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
const LETTERS = ["#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "…"];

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
  const restored = useRef(!entry.scrollTop);

  // ---------- data ----------
  useEffect(() => {
    let live = true;
    void client.ready.then(() =>
      (scope ? albums.favoritesQuery(prefs.albumsSort, prefs.albumsDir, 0, BLOCK) : albums.query(prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, 0, BLOCK)).then((v) => {
        if (!live) return;
        blocks.current = new Map([[0, v.rows]]);
        pending.current.clear();
        setView(v);
      }),
    );
    return () => {
      live = false;
    };
  }, [client, prefs.albumsSort, prefs.albumsDir, prefs.albumsFormat, prefs.albumsSource, changed, scope, favKey]);
  const getAlbum = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = useCallback(
    (from: number, to: number) => {
      if (!view) return;
      for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(view.count - 1, to) / BLOCK); b++) {
        if (blocks.current.has(b) || pending.current.has(b)) continue;
        pending.current.add(b);
        const viewId = view.viewId;
        void albums.rows(viewId, b * BLOCK, BLOCK).then((rows) => {
          pending.current.delete(b);
          if (viewId !== view.viewId) return;
          blocks.current.set(b, rows);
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
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
      estimateSize: (i) => (isPreview(i) ? rowH * 2.2 : rowH),
      overscan: 2,
      scrollMargin,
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
      if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, cols, expanded, virtualizer]);

  // ---------- history: scroll and focus ----------
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  useEffect(() => saveEntry(entry, { focus }), [entry, focus]);

  // ---------- interaction ----------
  const toggle = (index: number, a: AlbumRow) => setExpanded((e) => (e?.id === a.id ? null : { id: a.id, index }));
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
    else if (e.key === "Escape" && expanded) setExpanded(null);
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
            previewRow={previewRow}
            getAlbum={getAlbum}
            handlers={onCard}
            pendingFocus={pendingFocus}
            gridRef={gridRef}
            artVersion={artVersion}
            onClosePreview={() => {
              if (!expanded) return;
              const i = expanded.index;
              setExpanded(null);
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
  previewRow: number;
  getAlbum: (i: number) => AlbumRow | undefined;
  handlers: RefObject<CardHandlers>;
  pendingFocus: RefObject<number>;
  gridRef: RefObject<HTMLDivElement | null>;
  artVersion: number;
  onClosePreview: () => void;
}

/** The only part that re-renders while scrolling (when a row enters or leaves) or when albums arrive. */
function GridLayer({ ranges, virtualizer, scrollMargin, cols, count, focus, expanded, previewRow, getAlbum, handlers, pendingFocus, gridRef, artVersion, onClosePreview }: GridLayerProps) {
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
                <AlbumPreview id={expanded.id} onClose={onClosePreview} />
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

/** XC-AZRail: letters for name sorts (# A–Z …), decades for Year. Unavailable entries are disabled. */
export const Rail = memo(function Rail({ view, onJump }: { view: Pick<AlbumView, "railKind" | "rail">; onJump: (index: number) => void }) {
  const labels = view.railKind === "letters" ? LETTERS : view.rail.map((r) => r.label);
  const at = new Map(view.rail.map((r) => [r.label, r.index]));
  return (
    <nav className="al-rail" aria-label={t("albums.rail.label")}>
      {labels.map((l) => {
        const index = at.get(l);
        const aria =
          view.railKind === "decades" ? t("albums.rail.decade", { decade: l }) : l === "…" ? t("albums.rail.other") : t("albums.rail.letter", { letter: l });
        return (
          <button key={l} type="button" className="al-rail-btn t-caption" disabled={index === undefined} aria-label={aria} onClick={() => index !== undefined && onJump(index)}>
            {view.railKind === "decades" && l !== "…" ? l.slice(2) : l}
          </button>
        );
      })}
    </nav>
  );
});
