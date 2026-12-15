// R3 One TrackList on the library table engine (.tm, virtualised in the page scroll).
// Single: --row-track (follows density), no art, for lists whose artist is the same on every row (Album, Artist all
// tracks). Double: 48 px (--art-xs + --space-400), 32 px art, title over artist, for lists where artists mix
// (Playlist, Favorites, Artist top tracks). Fixed column order:
//   # · art · title(+artist) · album · context (Added | Rating | Year) · ♥ · plays · time · ⋯
// a page drops columns, never reorders them. Narrow (the table can't hold the title at twice its minimum): Album and
// the context column drop and a Double row shows "artist · album" under the title.
// 1.2 CR-18 · L1 Compact: in the Compact density every list is one 32 px line (--row-track), no dividers, rounded
// rows, a 24 px cover in mixed lists with the artist in its own column after the title, slim # / plays / time, and
// the list capped at --tracklist-max. When it gets narrow Plays drops, then the artist column.
// Behaviour is the same on every list (L1.3 R7 track rows): the number or art zone plays, a click selects (Ctrl
// toggles, Shift extends), double-click and Enter play, arrows / Home / End / Page move, Shift extends, Ctrl A
// selects all, Esc clears, Menu or Shift F10 opens the row menu, F toggles ♥, 1–5 / 0 rate. Pages bring their data
// (count + getRow + onRange for block loading), the play action, the menu, ratings and drag.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type MutableRefObject, type PointerEvent, type ReactNode, type RefObject } from "react";
import { actions } from "../../library/actions";
import { isFav, setFavorites, useFavVersion } from "../../library/collections";
import { player, usePlaying } from "../../library/player";
import { rateTargets, ratingKey, ratingOf, useRatingVersion } from "../../library/rating";
import type { TrackRow } from "../../library/types";
import { num, t } from "../../i18n";
import { formatTime } from "../../mock/library";
import { usePrefs } from "../../prefs/prefs";
import { AlbumArtLive, CoverPlaceholder } from "../../pages/albums/AlbumArt";
import { BoxArt, EqBars } from "../box";
import { IconButton } from "../controls";
import { FavoriteButton } from "../Favorite";
import { Icon } from "../Icon";
import type { MenuAnchor } from "../Menu";
import { createRangeStore, scrollToIndexUnder, useQuietVirtualizer, useScrollMargin, type RangeStore } from "../quiet-virtual";
import { RatingStars } from "../Rating";
import "../../pages/all-music.css";
import "./tracklist.css";

export type TLSize = "single" | "double";
/** Optional columns, always drawn in this order (R3). # · title · ⋯ are always there; art comes with Double. */
export type TLCol = "album" | "added" | "rating" | "year" | "fav" | "plays" | "time";
const ORDER: TLCol[] = ["album", "added", "rating", "year", "fav", "plays", "time"];

export interface TrackListApi {
  focus: () => number;
  setFocus: (i: number) => void;
  setSelection: (s: Set<number>) => void;
  scrollTo: (i: number) => void;
}

export interface TrackListProps {
  /** DOM id prefix (row ids `${id}-row-${i}`) */
  id: string;
  label: string;
  size: TLSize;
  cols: TLCol[];
  count: number;
  getRow: (i: number) => TrackRow | undefined;
  /** changes when rows load or change: the row layer renders again */
  version: unknown;
  scrollRef: RefObject<HTMLElement | null>;
  /** visible range (block loading, scroll memory) */
  onRange?: (first: number, last: number) => void;
  onPlay: (i: number) => void;
  /** the row menu for `targets` (the selection when `i` is in it, else `i`) */
  onMenu: (at: MenuAnchor, targets: number[], i: number, opener: HTMLElement | null) => void;
  /** the # cell (default: position) */
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  /** group heads (album discs): the head is drawn above row `at` */
  heads?: { at: number; node: ReactNode }[];
  addedLabel?: string;
  addedOf?: (row: TrackRow) => ReactNode;
  /** rating column editable / 1–5 keys: set ratings here (default: the library rate helper) */
  rate?: (rows: TrackRow[], n: number) => void;
  /** after the title (a format badge on mixed albums) */
  titleExtra?: (row: TrackRow) => ReactNode;
  /** pointer down on a row: start a drag (playlist reorder, tracks to a playlist) */
  onDragStart?: (e: PointerEvent, targets: number[], i: number) => void;
  /** drag handle in the # cell (playlist Custom order) and drop targets for `dropList` */
  grip?: boolean;
  dropList?: string;
  dropAccept?: string;
  /** page keys first (playlist Alt ↑↓, Delete); true = handled */
  onKeyExtra?: (e: KeyboardEvent, focus: number, targets: number[]) => boolean;
  initialFocus?: number;
  onFocusChange?: (i: number) => void;
  onSelectionChange?: (s: Set<number>) => void;
  apiRef?: MutableRefObject<TrackListApi | null>;
  /** no virtualisation needed and no head stickiness (a short list such as Top tracks) */
  short?: boolean;
}

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const CHUNK = 8;

const WIDTH: Record<TLCol | "num" | "grip" | "art" | "title" | "more", string> = {
  num: "var(--control-md)",
  grip: "var(--control-lg)",
  art: "var(--art-xs)",
  ["title"]: "minmax(var(--col-title-min), 3fr)",
  album: "minmax(var(--col-album-min), 2fr)",
  added: "var(--col-added-w)",
  rating: "calc(var(--control-xs) * 5)",
  year: "var(--col-year-w)",
  fav: "var(--control-xs)",
  plays: "var(--col-plays-w)",
  time: "var(--col-time-w)",
  more: "var(--control-xs)",
};
const FIXED: Record<string, string[]> = {
  num: ["--control-md"],
  grip: ["--control-lg"],
  art: ["--art-xs"],
  ["title"]: ["--col-title-min", "--col-title-min"],
  album: ["--col-album-min"],
  added: ["--col-added-w"],
  rating: ["--control-xs", "--control-xs", "--control-xs", "--control-xs", "--control-xs"],
  year: ["--col-year-w"],
  fav: ["--control-xs"],
  plays: ["--col-plays-w"],
  time: ["--col-time-w"],
  more: ["--control-xs"],
};
const NARROW_DROP: TLCol[] = ["album", "added", "year"];
/** Compact (L1): slimmer fixed columns; ♥ and ⋯ keep their 24 px targets. */
const COMPACT_WIDTH: Partial<Record<keyof typeof WIDTH, string>> = {
  num: "var(--control-xs)",
  art: "var(--control-xs)",
  plays: "var(--control-sm)",
  time: "calc(var(--control-sm) + var(--space-200))",
};
const COMPACT_FIXED: Record<string, string[]> = {
  num: ["--control-xs"],
  // the list is capped at 640: the title needs its minimum once, not twice
  ["title"]: ["--col-title-min"],
  art: ["--control-xs"],
  plays: ["--control-sm"],
  time: ["--control-sm", "--space-200"],
  artist: ["--col-album-min"],
};
const NO_HEADS: { at: number; node: ReactNode }[] = [];

export function TrackList(p: TrackListProps) {
  const prefs = usePrefs();
  const compact = prefs.density === "compact";
  const double = p.size === "double";
  /** title over artist (Double outside Compact) */
  const twoLine = double && !compact;
  const rowH = useMemo(() => (twoLine ? cssPx("--art-xs") + cssPx("--space-400") : cssPx("--row-track")), [twoLine, prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const headH = useMemo(() => cssPx("--disc-heading-h"), []);
  const tableRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [focus, setFocusState] = useState(p.initialFocus ?? -1);
  const [sel, setSelState] = useState<Set<number>>(() => new Set());
  const anchor = useRef(-1);
  const setFocus = (i: number) => {
    setFocusState(i);
    p.onFocusChange?.(i);
  };
  const setSel = (s: Set<number>) => {
    setSelState(s);
    p.onSelectionChange?.(s);
  };

  // columns: the page's set in the fixed order; narrow drops the wide ones (Compact: then Plays, then the artist)
  const [drop, setDrop] = useState(0);
  const wanted = ORDER.filter((c) => p.cols.includes(c));
  const artistCol = compact && double;
  const steps = compact ? 3 : 1;
  const colsAt = (d: number) => {
    let c = d >= 1 ? wanted.filter((x) => !NARROW_DROP.includes(x)) : wanted;
    if (d >= 2) c = c.filter((x) => x !== "plays");
    return c;
  };
  const artistAt = (d: number) => artistCol && d < 3;
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const fixed = (k: string) => ((compact && COMPACT_FIXED[k]) || FIXED[k]).reduce((a, v) => a + cssPx(v), 0);
    const need = (d: number) => {
      const keys = [p.grip ? "grip" : "num", ...(double ? ["art"] : []), "title", ...(artistAt(d) ? ["artist"] : []), ...colsAt(d), "more"];
      return keys.reduce((s, k) => s + fixed(k), 0) + cssPx("--space-300") * keys.length;
    };
    const ro = new ResizeObserver(([e]) => {
      let d = 0;
      while (d < steps && e.contentRect.width < need(d)) d++;
      setDrop(d);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [wanted.join(), double, p.grip, compact]); // eslint-disable-line react-hooks/exhaustive-deps
  const narrow = drop > 0;
  const cols = colsAt(drop);
  const withArtist = artistAt(drop);
  const w = (k: keyof typeof WIDTH) => (compact && COMPACT_WIDTH[k]) || WIDTH[k];
  const template = [p.grip ? w("grip") : w("num"), ...(double ? [w("art")] : []), w("title"), ...(withArtist ? [WIDTH.album] : []), ...cols.map((c) => w(c)), w("more")].join(" ");

  // group heads: rows move down by one head height per head above them
  const heads = p.heads ?? NO_HEADS;
  const headAt = useMemo(() => new Map(heads.map((h) => [h.at, h.node])), [heads]);
  const before = useMemo(() => {
    const starts = heads.map((h) => h.at).sort((a, b) => a - b);
    return (i: number) => {
      let n = 0;
      for (const s of starts) if (s <= i) n++;
      return n;
    };
  }, [heads]);
  const top = useMemo(() => (i: number) => i * rowH + before(i) * headH, [rowH, before, headH]);

  const scrollMargin = useScrollMargin(listRef, p.scrollRef, [p.count > 0, narrow]);
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const onRange = useRef(p.onRange);
  onRange.current = p.onRange;
  const virtualizer = useQuietVirtualizer(
    { count: p.count, getScrollElement: () => p.scrollRef.current, estimateSize: (i) => rowH + (headAt.has(i) ? headH : 0), overscan: 12, scrollMargin },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      onRange.current?.(first, last);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, headH, headAt, virtualizer]);
  useEffect(() => onRange.current?.(ranges.get().first, ranges.get().last), [p.version, p.count, ranges]);

  const scrollTo = (i: number) => scrollToIndexUnder(virtualizer, i, "auto", gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0);
  if (p.apiRef) p.apiRef.current = { focus: () => focus, setFocus, setSelection: setSel, scrollTo };

  // ---------- selection, keys, menu ----------
  const targets = (i: number) => (sel.has(i) ? [...sel].sort((a, b) => a - b) : [i]);
  const rowsOf = (is: number[]) => is.map(p.getRow).filter((r): r is TrackRow => !!r);
  const range = (a: number, b: number) => {
    const s = new Set<number>();
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) s.add(k);
    return s;
  };
  const move = (i: number, extend: boolean) => {
    if (!p.count) return;
    const j = Math.max(0, Math.min(p.count - 1, i));
    setFocus(j);
    if (extend) setSel(range(anchor.current >= 0 ? anchor.current : j, j));
    else {
      anchor.current = j;
      setSel(new Set([j]));
    }
    scrollTo(j);
  };
  const click = (e: MouseEvent, i: number) => {
    setFocus(i);
    if (e.shiftKey && anchor.current >= 0) setSel(range(anchor.current, i));
    else if (e.ctrlKey || e.metaKey) {
      const s = new Set(sel);
      if (s.has(i)) s.delete(i);
      else s.add(i);
      setSel(s);
      anchor.current = i;
    } else {
      setSel(new Set([i]));
      anchor.current = i;
    }
  };
  const menu = (at: MenuAnchor, i: number, opener: HTMLElement | null) => {
    if (!p.getRow(i)) return;
    const ts = targets(i);
    if (!sel.has(i)) {
      setSel(new Set([i]));
      anchor.current = i;
    }
    setFocus(i);
    p.onMenu(at, ts, i, opener ?? gridRef.current);
  };
  const rateRows = (rows: TrackRow[], n: number) => {
    const ok = rows.filter((r) => !r.missing && !r.offline);
    if (!ok.length || !actions.available) return;
    if (p.rate) p.rate(ok, n);
    else rateTargets(n, ok);
  };
  const pageRows = () => Math.max(1, Math.floor((p.scrollRef.current?.clientHeight ?? 400) / rowH) - 2);
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (p.onKeyExtra?.(e, focus, focus >= 0 ? targets(focus) : [])) return e.preventDefault();
    const n = ratingKey(e);
    if (k === "ArrowDown") move(focus + 1, e.shiftKey);
    else if (k === "ArrowUp") move(focus - 1, e.shiftKey);
    else if (k === "PageDown") move(focus + pageRows(), e.shiftKey);
    else if (k === "PageUp") move(focus - pageRows(), e.shiftKey);
    else if (k === "Home") move(0, e.shiftKey);
    else if (k === "End") move(p.count - 1, e.shiftKey);
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === "a") setSel(range(0, p.count - 1));
    else if (k === "Escape" && sel.size) setSel(new Set());
    else if (k === "Enter" && focus >= 0) p.onPlay(focus);
    else if (n !== null && focus >= 0) rateRows(rowsOf(targets(focus)), n);
    else if ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && focus >= 0) {
      const r = p.getRow(focus);
      if (r && actions.available && !r.offline) void setFavorites("track", [r.id], !isFav("track", r.id, r.favorite));
    } else if ((k === "ContextMenu" || (k === "F10" && e.shiftKey)) && focus >= 0) {
      const el = document.getElementById(`${p.id}-row-${focus}`);
      menu({ rect: (el ?? gridRef.current!).getBoundingClientRect(), align: "end" }, focus, gridRef.current);
    } else return;
    e.preventDefault();
  };

  // rows and each row are memoised: while scrolling only rows entering the range render
  const live = useRef({ click, menu, play: p.onPlay, drag: (_e: PointerEvent, _i: number) => {}, rate: (_r: TrackRow, _n: number) => {} });
  live.current = {
    click,
    menu,
    play: p.onPlay,
    drag: (e, i) => {
      if (!p.onDragStart || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
      if ((e.target as HTMLElement).closest("button, .box-play, .rt")) return;
      p.onDragStart(e, targets(i), i);
    },
    rate: (r, n) => rateRows([r], n),
  };
  const cb = useMemo<RowCallbacks>(
    () => ({
      click: (e, i) => live.current.click(e, i),
      menu: (a, i, o) => live.current.menu(a, i, o),
      play: (i) => live.current.play(i),
      drag: (e, i) => live.current.drag(e, i),
      rate: (r, n) => live.current.rate(r, n),
    }),
    [],
  );

  const sr = (label: string) => (
    <div role="columnheader" className="tm-hcell t-caption tm-sr">
      <span className="tm-sr-only">{label}</span>
    </div>
  );
  const LABEL: Record<TLCol, ReactNode> = {
    album: <div role="columnheader" className="tm-hcell t-caption">{t("col.album")}</div>,
    added: <div role="columnheader" className="tm-hcell t-caption">{p.addedLabel ?? t("pl.col.added")}</div>,
    rating: <div role="columnheader" className="tm-hcell t-caption">{t("col.rating")}</div>,
    year: <div role="columnheader" className="tm-hcell t-caption tm-end">{t("col.year")}</div>,
    fav: sr(t("col.favorite")),
    plays: <div role="columnheader" className="tm-hcell t-caption tm-end">{t("detail.col.plays")}</div>,
    time: <div role="columnheader" className="tm-hcell t-caption tm-end">{t("col.duration")}</div>,
  };
  // cell renderers from the page change every render: called through a ref so rows stay memoised
  const fns = useRef({ numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra });
  fns.current = { numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra };
  const has = `${!!p.numberOf}${!!p.addedOf}${!!p.titleExtra}`;
  const editable = !!p.rate || cols.includes("rating");
  const colKey = cols.join();
  const shape = useMemo<RowShape>(
    () => ({
      id: p.id,
      double,
      twoLine,
      artist: withArtist,
      cols,
      narrow,
      grip: !!p.grip,
      drop: !!p.dropList,
      numberOf: p.numberOf ? (r, i) => fns.current.numberOf?.(r, i) : undefined,
      addedOf: p.addedOf ? (r) => fns.current.addedOf?.(r) : undefined,
      titleExtra: p.titleExtra ? (r) => fns.current.titleExtra?.(r) : undefined,
      editable,
    }),
    [p.id, double, twoLine, withArtist, colKey, narrow, p.grip, p.dropList, has, editable], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <div ref={tableRef} className="tm-table tk" data-size={p.size} data-compact={compact || undefined} data-short={p.short || undefined} style={{ "--tm-cols": template } as CSSProperties}>
      <div
        ref={gridRef}
        className="tm-grid"
        role="grid"
        aria-label={p.label}
        aria-rowcount={p.count + 1}
        aria-multiselectable
        aria-activedescendant={focus >= 0 ? `${p.id}-row-${focus}` : undefined}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => focus < 0 && p.count > 0 && setFocus(Math.max(0, ranges.get().first))}
      >
        <div className="tm-head" role="row" aria-rowindex={1}>
          <div role="columnheader" className="tm-hcell t-caption tm-num">{t("col.index")}</div>
          {double ? sr(t("col.art")) : null}
          <div role="columnheader" className="tm-hcell t-caption">{t("col.title")}</div>
          {withArtist ? <div role="columnheader" className="tm-hcell t-caption">{t("col.artist")}</div> : null}
          {cols.map((c) => (
            <Hc key={c}>{LABEL[c]}</Hc>
          ))}
          {sr(t("col.more"))}
        </div>
        <div ref={listRef} className="tm-list" data-drop-list={p.dropList} data-drop-accept={p.dropAccept} style={{ blockSize: virtualizer.getTotalSize() }}>
          <Rows ranges={ranges} top={top} headAt={headAt} headH={headH} getRow={p.getRow} version={p.version} focus={focus} sel={sel} shape={shape} cb={cb} />
        </div>
      </div>
    </div>
  );
}
const Hc = ({ children }: { children: ReactNode }) => <>{children}</>;

interface RowShape {
  id: string;
  double: boolean;
  /** title over artist (Double outside Compact) */
  twoLine: boolean;
  /** Compact mixed list: the artist in its own column */
  artist: boolean;
  cols: TLCol[];
  narrow: boolean;
  grip: boolean;
  drop: boolean;
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  addedOf?: (row: TrackRow) => ReactNode;
  titleExtra?: (row: TrackRow) => ReactNode;
  editable: boolean;
}
interface RowCallbacks {
  click: (e: MouseEvent, i: number) => void;
  menu: (at: MenuAnchor, i: number, opener: HTMLElement | null) => void;
  play: (i: number) => void;
  drag: (e: PointerEvent, i: number) => void;
  rate: (row: TrackRow, n: number) => void;
}
interface RowsProps {
  ranges: RangeStore;
  top: (i: number) => number;
  headAt: Map<number, ReactNode>;
  headH: number;
  getRow: (i: number) => TrackRow | undefined;
  version: unknown;
  focus: number;
  sel: Set<number>;
  shape: RowShape;
  cb: RowCallbacks;
}

/** Only this layer re-renders while scrolling (quiet virtualizer). */
const Rows = memo(function Rows({ ranges, top, headAt, headH, getRow, focus, sel, shape, cb }: RowsProps) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const playing = usePlaying();
  useFavVersion();
  useRatingVersion();
  const out: ReactNode[] = [];
  for (let i = Math.max(0, r.from); i <= r.to; i++) {
    const y = top(i);
    const head = headAt.get(i);
    if (head) {
      out.push(
        <div key={`h${i}`} role="row" className="tk-head-row" style={{ translate: `0 ${y - headH}px` }}>
          <div role="rowheader" className="tk-head-cell">
            {head}
          </div>
        </div>,
      );
    }
    const row = getRow(i);
    if (!row) {
      out.push(<div key={`s${i}`} className="tm-row tm-skeleton" style={{ translate: `0 ${y}px` }} aria-hidden />);
      continue;
    }
    const now = row.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
    out.push(
      <Line
        key={`${i}-${row.id}`}
        i={i}
        row={row}
        y={y}
        now={now}
        focused={focus === i}
        selected={sel.has(i)}
        fav={isFav("track", row.id, row.favorite)}
        rating={ratingOf(row.id, row.rating)}
        shape={shape}
        cb={cb}
      />,
    );
  }
  return <>{out}</>;
});

const Line = memo(function Line({ i, row, y, now, focused, selected, fav, rating, shape, cb }: { i: number; row: TrackRow; y: number; now?: string; focused: boolean; selected: boolean; fav: boolean; rating: number; shape: RowShape; cb: RowCallbacks }) {
  const [hot, setHot] = useState(false);
  const playable = !row.missing && !row.unsupported && !row.offline && player.available;
  const active = hot || focused;
  const numCell = now ? <EqBars paused={now === "paused"} /> : <span className="t-tech tm-index">{shape.numberOf ? shape.numberOf(row, i) : num(i + 1)}</span>;
  const playLabel = active ? t("row.play", { title: row.title }) : "";
  const sub = row.missing ? t("missing.fileNotFound") : shape.narrow ? [row.artist, row.album].filter(Boolean).join(" · ") : (row.artist ?? "");
  const cell = (c: TLCol) => {
    switch (c) {
      case "album":
        return <div key={c} role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.album ?? ""}</div>;
      case "added":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-text">{shape.addedOf?.(row) ?? ""}</div>;
      case "rating":
        return (
          <div key={c} role="gridcell" className="tk-rating">
            <RatingStars value={rating} tabIndex={-1} disabled={!shape.editable || row.missing || row.offline || !actions.available} reason={t("rating.unavailable")} onSet={(v) => cb.rate(row, v)} />
          </div>
        );
      case "year":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end">{row.year ?? ""}</div>;
      case "fav":
        return (
          <div key={c} role="gridcell" className="tm-fav">
            {active || fav ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
          </div>
        );
      case "plays":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end">{row.plays ? num(row.plays) : ""}</div>;
      case "time":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div>;
    }
  };
  return (
    <div
      id={`${shape.id}-row-${i}`}
      role="row"
      aria-rowindex={i + 2}
      aria-selected={selected}
      className="tm-row tk-row"
      data-focused={focused || undefined}
      data-missing={row.missing || undefined}
      data-unavailable={row.unsupported || row.offline || undefined}
      data-playing={now}
      data-box="track"
      data-drop-index={shape.drop ? i : undefined}
      style={{ translate: `0 ${y}px` }}
      onPointerDown={(e) => cb.drag(e, i)}
      onClick={(e) => cb.click(e, i)}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button, .rt")) return;
        if (playable) cb.play(i);
      }}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        cb.menu({ x: e.clientX, y: e.clientY }, i, null);
      }}
    >
      <div role="gridcell" className="tm-lead tk-lead">
        {shape.grip ? <Icon name="grip" size="xs" className="tk-grip" label={t("pl.handle")} /> : null}
        {shape.double ? (
          numCell
        ) : (
          <BoxArt shape="row" active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {numCell}
          </BoxArt>
        )}
      </div>
      {shape.double ? (
        <div role="gridcell" className="tk-art">
          <BoxArt shape="cover" className="tk-cover" active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {row.albumId ? <AlbumArtLive id={row.albumId} px={256} /> : <CoverPlaceholder />}
          </BoxArt>
        </div>
      ) : null}
      <div role="gridcell" className="tm-title tk-title">
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        {shape.twoLine ? (
          <span className="tk-two">
            <span className="t-body meta tm-text box-title" dir="auto">
              {row.title}
            </span>
            <span className="t-meta tm-sub tm-text" dir="auto">
              {sub}
            </span>
          </span>
        ) : (
          <span className="t-body meta tm-text box-title" dir="auto">
            {row.title}
          </span>
        )}
        {shape.titleExtra?.(row)}
        {!shape.twoLine && row.missing ? <span className="t-meta tm-state-note">{t("missing.fileNotFound")}</span> : null}
      </div>
      {shape.artist ? (
        <div role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">
          {row.artist ?? ""}
        </div>
      ) : null}
      {shape.cols.map(cell)}
      <div role="gridcell" className="tm-more">
        {active || selected ? (
          <IconButton
            icon="more"
            label={t("ctx.label", { name: row.title })}
            size="xs"
            tabIndex={-1}
            aria-haspopup="menu"
            onClick={(e) => {
              e.stopPropagation();
              cb.menu({ rect: e.currentTarget.getBoundingClientRect(), align: "end" }, i, e.currentTarget);
            }}
          />
        ) : null}
      </div>
    </div>
  );
});
