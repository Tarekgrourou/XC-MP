// Albums › List (CR-05, 1.3 E14 alist, P4): cover + Album, Album artist, Year, Tracks, Length, Format (badge, none
// when unknown), Plays. The Columns menu adds Added, Genre, Source. Headers sort the shared album view. Virtualized on the
// workspace scroller like the Grid; A–Z / decade rail. Click selects, double click or Enter opens the album page.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import type { AlbumRow, AlbumSortKey } from "../../library/albums";
import { useLibraryStatus } from "../../library/status";
import { t, num, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { setPrefs, usePrefs, type Prefs } from "../../prefs/prefs";
import { useBreakpoint } from "../../shell/breakpoints";
import { saveEntry } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { BoxArt, EqBars } from "../../ui/box";
import { playAlbum } from "./AlbumActions";
import { IconButton } from "../../ui/controls";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { createRangeStore, useQuietVirtualizer, useScrollMargin, offsetIn, type RangeStore } from "../../ui/quiet-virtual";
import { AlbumArt } from "./AlbumArt";
import { formatLength } from "./AlbumTracklist";
import { Rail, isSelected, selectionKeys, type ViewProps } from "./AlbumsPage";
import "../all-music.css";

const CHUNK = 8;
const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
type Extra = Prefs["albumsListCols"][number];
const EXTRAS: { key: Exclude<Extra, "plays">; label: MessageKey }[] = [
  { key: "added", label: "albums.col.added" },
  { key: "genre", label: "albums.col.genre" },
  { key: "source", label: "albums.col.source" },
];

interface Col {
  key: string;
  label: MessageKey;
  width: string;
  sort?: AlbumSortKey;
  align?: "end" | "num";
  cell: (a: AlbumRow) => ReactNode;
}

export function AlbumList(p: ViewProps) {
  const { data, scrollRef, entry } = p;
  const prefs = usePrefs();
  const status = useLibraryStatus();
  const { mode } = useBreakpoint();
  const view = data?.view ?? null;
  const count = view?.count ?? 0;
  const getAlbum = data?.getAlbum ?? (() => undefined);
  const [focus, setFocus] = useState(entry.focus ?? 0);
  useEffect(() => saveEntry(entry, { focus }), [entry, focus]);

  const sourceName = useCallback((id: number) => status.sources.find((s) => s.id === id)?.path ?? "", [status.sources]);
  const cols: Col[] = useMemo(() => {
    const base: Col[] = [
      { key: "album", label: "albums.col.album", width: "minmax(var(--col-title-min), 2fr)", sort: "title", cell: (a) => <AlbumCell a={a} version={p.artVersion} /> },
      { key: "artist", label: "albums.col.artist", width: "minmax(var(--col-artist-min), 1.2fr)", sort: "artist", cell: (a) => <span className="tm-text tm-sub" dir="auto">{a.artist ?? ""}</span> },
      { key: "year", label: "albums.col.year", width: "var(--col-year-w)", sort: "year", align: "end", cell: (a) => (a.year ? <span className="tm-sub">{a.year}</span> : null) },
      { key: "tracks", label: "albums.col.tracks", width: "var(--col-plays-w)", align: "end", cell: (a) => <span className="tm-sub">{num(a.tracks)}</span> },
      { key: "time", label: "albums.col.time", width: "var(--col-format-min)", align: "end", cell: (a) => <span className="tm-sub" dir="ltr">{formatLength(a.durationSec)}</span> },
      { key: "format", label: "albums.col.format", width: "var(--col-format-w)", cell: (a) => (a.format ? <span className="tm-badge t-badge" data-hires={a.hiRes || undefined} dir="ltr">{a.format}</span> : null) },
      { key: "plays", label: "albums.col.plays", width: "var(--col-plays-w)", sort: "plays", align: "end", cell: (a) => <span className="tm-sub">{a.plays ? num(a.plays) : ""}</span> },
    ];
    const extra: Record<Exclude<Extra, "plays">, Col> = {
      added: { key: "added", label: "albums.col.added", width: "var(--col-added-w)", sort: "added", align: "end", cell: (a) => (a.added ? <span className="tm-sub">{formatDate(a.added)}</span> : null) },
      genre: { key: "genre", label: "albums.col.genre", width: "var(--col-genre-w)", cell: (a) => <span className="tm-text tm-sub" dir="auto">{a.genre ?? ""}</span> },
      source: { key: "source", label: "albums.col.source", width: "minmax(var(--col-path-min), 1fr)", cell: (a) => <span className="tm-text tm-sub" dir="auto">{sourceName(a.sourceId)}</span> },
    };
    // Plays is a base column since 1.3 (E14); a saved "plays" extra from 1.1 is skipped
    return [...base, ...prefs.albumsListCols.filter((k): k is Exclude<Extra, "plays"> => k !== "plays").map((k) => extra[k])];
  }, [prefs.albumsListCols, p.artVersion, sourceName]);
  const template = [...cols.map((c) => c.width), "var(--control-sm)"].join(" ");

  // ---------- virtual rows on the workspace scroller ----------
  const bodyRef = useRef<HTMLDivElement>(null);
  const rowH = useMemo(() => cssPx("--row-directory"), [prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const scrollMargin = useScrollMargin(bodyRef, scrollRef, [view !== null]);
  // the rendered range moves in steps of CHUNK rows, so most scroll frames commit nothing (as All Music)
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const ensureRef = useRef(data?.ensure);
  ensureRef.current = data?.ensure;
  const restored = useRef(false);
  const virtualizer = useQuietVirtualizer(
    {
      count,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => rowH,
      overscan: 8,
      scrollMargin,
      getItemKey: (i) => `a${i}`,
    },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      if (vi.length) ensureRef.current?.(first - 20, last + 40);
      if (restored.current && scrollRef.current) saveEntry(entry, { scrollTop: scrollRef.current.scrollTop });
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);
  // history: back to the same place
  useLayoutEffect(() => {
    if (restored.current || !view || !scrollRef.current || scrollMargin !== (bodyRef.current ? offsetIn(bodyRef.current, scrollRef.current) : -1)) return;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
    restored.current = true;
  });

  // ---------- interaction ----------
  const focusRow = (i: number) => {
    const j = Math.max(0, Math.min(count - 1, i));
    setFocus(j);
    virtualizer.scrollToIndex(j, { align: "auto" });
  };
  const jump = useCallback((i: number) => {
    virtualizer.scrollToIndex(i, { align: "start" });
    setFocus(i);
  }, [virtualizer]);
  const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? rowH * 10) / rowH) - 1);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (selectionKeys(e, p)) return e.preventDefault();
    const a = getAlbum(focus);
    if (e.key === "ArrowDown") focusRow(focus + 1);
    else if (e.key === "ArrowUp") focusRow(focus - 1);
    else if (e.key === "PageDown") focusRow(focus + page);
    else if (e.key === "PageUp") focusRow(focus - page);
    else if (e.key === "Home") focusRow(0);
    else if (e.key === "End") focusRow(count - 1);
    else if (e.key === "Enter" && a) p.open(a);
    else if (e.key === " ") p.select(focus, { ctrl: true, shift: e.shiftKey });
    else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      const row = bodyRef.current?.querySelector<HTMLElement>(`[data-album-index="${focus}"]`);
      if (!a || !row) return;
      const r = row.getBoundingClientRect();
      p.openCtx({ x: r.left + r.width / 2, y: r.bottom, a, index: focus, opener: row });
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && view?.railKind === "letters") {
      const k = e.key.toUpperCase();
      const hit = view.rail.find((r) => r.label === (/[A-Z]/.test(k) ? k : /[0-9]/.test(k) ? "#" : ""));
      if (!hit) return;
      jump(hit.index);
    } else return;
    e.preventDefault();
  };
  // R7: the row (outside the cover) is the text zone: click opens, Ctrl / Shift click select
  const onRowClick = (i: number, a: AlbumRow, e: React.MouseEvent) => {
    setFocus(i);
    if (e.ctrlKey || e.metaKey || e.shiftKey) return p.select(i, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
    p.open(a);
  };
  // one stable object for the rows: memoized rows never re-render because a handler was re-created
  const live = useRef({ onRowClick, openCtx: p.openCtx, setFocus });
  live.current = { onRowClick, openCtx: p.openCtx, setFocus };
  const handlers = useMemo<RowHandlers>(
    () => ({
      click: (i, a, e) => live.current.onRowClick(i, a, e),
      ctx: (i, a, at, opener) => (live.current.setFocus(i), live.current.openCtx({ ...at, a, index: i, opener })),
    }),
    [],
  );
  const sortBy = (key: AlbumSortKey) =>
    prefs.albumsSort === key ? setPrefs({ albumsDir: prefs.albumsDir === 1 ? -1 : 1 }) : setPrefs({ albumsSort: key, albumsDir: key === "plays" || key === "added" ? -1 : 1 });

  const colMenu = useMenu();
  const colEntries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("albums.columns") },
    ...EXTRAS.map((c): MenuEntry => {
      const on = prefs.albumsListCols.includes(c.key);
      return { id: c.key, label: t(c.label), checked: on, onSelect: () => setPrefs({ albumsListCols: on ? prefs.albumsListCols.filter((k) => k !== c.key) : [...prefs.albumsListCols, c.key] }) };
    }),
  ];

  const showRail = mode !== "rail" && view !== null && view.railKind !== "none" && count > 0;
  return (
    <div className="al-body" data-rail={showRail || undefined}>
      <div className="tm-table al-list" style={{ ["--tm-cols" as string]: template }}>
        <div className="tm-head" role="presentation" onContextMenu={(e) => (e.preventDefault(), colMenu.open({ x: e.clientX, y: e.clientY }, null))}>
          {cols.map((c) => {
            const sorted = c.sort && prefs.albumsSort === c.sort;
            return (
              <div
                key={c.key}
                className={`tm-hcell t-label${c.align === "end" ? " tm-end" : ""}`}
                aria-sort={sorted ? (prefs.albumsDir === 1 ? "ascending" : "descending") : undefined}
              >
                {c.sort ? (
                  <button type="button" className="tm-sort" onClick={() => sortBy(c.sort!)}>
                    {t(c.label)}
                    {sorted ? <Icon name="down" size="sm" className={prefs.albumsDir === 1 ? "tm-asc" : undefined} /> : null}
                  </button>
                ) : (
                  t(c.label)
                )}
              </div>
            );
          })}
          <div className="tm-hcell tm-end">
            <IconButton icon="columns" size="sm" label={t("albums.columns")} aria-haspopup="menu" onClick={(e) => colMenu.openFromButton(e.currentTarget, "end")} />
          </div>
        </div>
        <div
          ref={bodyRef}
          className="tm-grid al-list-body"
          role="grid"
          tabIndex={0}
          aria-label={t("albums.grid.label")}
          aria-rowcount={count}
          aria-multiselectable
          onKeyDown={onKey}
          style={{ blockSize: virtualizer.getTotalSize() }}
        >
          <ListRows
            ranges={ranges}
            rowH={rowH}
            getAlbum={getAlbum}
            cols={cols}
            sel={p.sel}
            focus={focus}
            playingAlbum={p.playingAlbum}
            queued={p.queued}
            version={p.artVersion}
            handlers={handlers}
          />
        </div>
      </div>
      {showRail && view ? <Rail view={view} onJump={jump} /> : null}
      {colMenu.state ? <Menu entries={colEntries} anchor={colMenu.state.anchor} label={t("albums.columns")} onClose={colMenu.close} returnFocus={colMenu.state.opener} /> : null}
    </div>
  );
}

interface RowHandlers {
  click: (i: number, a: AlbumRow, e: React.MouseEvent) => void;
  ctx: (i: number, a: AlbumRow, at: { x: number; y: number }, opener: HTMLElement) => void;
}
interface ListRowsProps {
  ranges: RangeStore;
  rowH: number;
  getAlbum: (i: number) => AlbumRow | undefined;
  cols: Col[];
  sel: ViewProps["sel"];
  focus: number;
  playingAlbum: number;
  queued: Set<number>;
  version: number;
  handlers: RowHandlers;
}

/** The only part that re-renders while scrolling; rows already on screen keep their render (memo). */
function ListRows({ ranges, rowH, getAlbum, cols, sel, focus, playingAlbum, queued, version, handlers }: ListRowsProps) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const out = [];
  for (let i = r.from; i <= r.to; i++) out.push(i);
  return (
    <>
      {out.map((index) => {
        const v = { index, key: `a${index}` };
        const a = getAlbum(index);
        const top = index * rowH;
        if (!a) {
          return (
            <div key={v.key} className="tm-row tm-skeleton al-list-row" style={{ transform: `translateY(${top}px)` }} aria-hidden>
              <span className="tm-bone" />
            </div>
          );
        }
        return (
          <ListRow
            key={v.key}
            a={a}
            index={v.index}
            top={top}
            cols={cols}
            selected={isSelected(sel, v.index)}
            focused={focus === v.index}
            mark={a.id === playingAlbum ? "p" : queued.has(a.id) ? "q" : ""}
            version={version}
            handlers={handlers}
          />
        );
      })}
    </>
  );
}

interface ListRowProps {
  a: AlbumRow;
  index: number;
  top: number;
  cols: Col[];
  selected: boolean;
  focused: boolean;
  /** "p" playing, "q" in the queue */
  mark: string;
  version: number;
  handlers: RowHandlers;
}

const ListRow = memo(function ListRow({ a, index, top, cols, selected, focused, mark, version, handlers }: ListRowProps) {
  return (
    <div
      className="tm-row al-list-row"
      role="row"
      aria-rowindex={index + 1}
      aria-selected={selected}
      data-album-index={index}
      data-focused={focused || undefined}
      data-playing={mark === "p" || undefined}
      data-box="album"
      data-unavailable={a.offline || undefined}
      style={{ transform: `translateY(${top}px)` }}
      onClick={(e) => handlers.click(index, a, e)}
      onContextMenu={(e) => {
        e.preventDefault();
        handlers.ctx(index, a, { x: e.clientX, y: e.clientY }, e.currentTarget);
      }}
    >
      {cols.map((c) => (
        <div key={c.key} role="gridcell" className={`al-list-cell t-body${c.align === "end" ? " tm-end" : ""}`}>
          {c.key === "album" ? <AlbumCell a={a} version={version} mark={mark} /> : c.cell(a)}
        </div>
      ))}
      <div role="gridcell" className="al-list-cell tm-end">
        <IconButton
          icon="more"
          size="sm"
          className="tm-more"
          label={t("album.more")}
          aria-haspopup="menu"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            handlers.ctx(index, a, { x: r.left, y: r.bottom }, e.currentTarget);
          }}
        />
      </div>
    </div>
  );
});

/** Cover (art.xs) + title; playing shows the levels mark, in queue a quiet mark. */
function AlbumCell({ a, version, mark = "" }: { a: AlbumRow; version: number; mark?: string }) {
  return (
    <span className="tm-title al-list-album">
      <BoxArt shape="cover" className="al-list-art" active playable={!a.offline} play={() => playAlbum(a, "play")} label={t("album.playAlbum", { title: a.title })}>
        <AlbumArt id={a.id} px={256} version={version} />
      </BoxArt>
      <span className="tm-text t-body box-title" dir="auto" title={a.title}>
        {a.title}
      </span>
      {mark === "p" ? <EqBars /> : null}
      {mark === "q" ? <span className="t-caption al-list-q">{t("albums.mark.inQueue")}</span> : null}
    </span>
  );
}
