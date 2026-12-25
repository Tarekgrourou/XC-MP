// 1.3 CR-22 · One list system on the .tm engine (virtualised in the page scroll). Track lists use three patterns:
//   table (P1)     one line, H1 header: # · title · artist · album · … · ♥ · plays · time · ⋯ (Loved & rated)
//   tracklist (P2) one line, no header, no art: # · title · ♥ · plays · time · ⋯ (Album, Artist all songs)
//   artwork (P3)   32 px art, title over artist, no header (Playlist, Top tracks, Favorites lists)
// Rows are 8 px inset, radius 6, no dividers; density changes the row height only (P1/P2 --row-track, P3 --tl-h-p3).
// Columns keep a fixed order; ♥ · plays · time · ⋯ are fixed trailing slots. W1: P2 adds Rating and Last played at
// 760 px, P3 adds Album at 760 and Added or Last played at 1,100; any pattern drops columns from the right when the
// title can't keep its minimum. Without a header, date cells label themselves ("added 2 Nov", "played 3 days ago").
// Behaviour is the same on every list (L1.3 R7 track rows): the number or art zone plays, a click selects (Ctrl
// toggles, Shift extends), double-click and Enter play, arrows / Home / End / Page move, Shift extends, Ctrl A
// selects all, Esc clears, Menu or Shift F10 opens the row menu, F toggles ♥, 1–5 / 0 rate. Pages bring their data
// (keys + getRow + onRange for block loading), the play action, the menu, ratings and drag.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type MutableRefObject, type PointerEvent, type ReactNode, type RefObject } from "react";
import { actions } from "../../library/actions";
import { isFav, setFavorites, useFavVersion } from "../../library/collections";
import { player, usePlaying } from "../../library/player";
import { rateTargets, ratingKey, ratingOf, useRatingVersion } from "../../library/rating";
import { targetStates, type TrackState } from "../../library/track-state";
import type { TrackRow } from "../../library/types";
import { num, t } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { relative } from "../../i18n/relative";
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
import { place, range, reconcile, start, stepFrom, targets as targetRows, type ListState } from "./selection";
import "../../pages/all-music.css";
import "./tracklist.css";

/** P1 table · P2 tracklist · P3 artwork · P5 ranked (1.3 CR-29 Most played: rank · cover · title / sub · bar · plays) */
export type TLPattern = "table" | "tracklist" | "artwork" | "ranked";
/** Optional columns, always drawn in this order. # · title · ⋯ are always there; art comes with the artwork pattern. */
export type TLCol = "artist" | "album" | "added" | "last" | "rating" | "year" | "format" | "bar" | "fav" | "plays" | "time";
const ORDER: TLCol[] = ["artist", "album", "added", "rating", "last", "year", "format", "bar", "fav", "plays", "time"];
/** never dropped when narrow: the fixed trailing slots */
const KEEP: TLCol[] = ["fav", "time"];

export interface TrackListApi {
  focus: () => number;
  /** nothing selected, no focused row */
  clear: () => void;
  /** after the user's own move: select these keys and focus this row once the list has this `content` */
  place: (content: readonly number[], sel: ReadonlySet<number>, focus: number) => void;
  scrollTo: (i: number) => void;
}

export interface TrackListProps {
  /** DOM id prefix (row ids `${id}-row-${i}`) */
  id: string;
  label: string;
  pattern: TLPattern;
  /** the page's columns; W1 columns (P2 Rating, Last played; P3 Album, Added / Last played) follow the width */
  cols: TLCol[];
  /** One key per row, for rows not loaded yet too: the track id, or with `content` the item's position in the playlist.
   *  The selection, the focused row and the Shift anchor follow the key when the rows change (selection.ts). */
  keys: readonly number[];
  /** a playlist (a track can be in it twice): the track ids by position; a change clears the selection */
  content?: readonly number[];
  getRow: (i: number) => TrackRow | undefined;
  /** changes when rows load or change: the row layer renders again */
  version: unknown;
  scrollRef: RefObject<HTMLElement | null>;
  /** visible range (block loading, scroll memory) */
  onRange?: (first: number, last: number) => void;
  onPlay: (i: number) => void;
  /** the row menu for the tracks `ids` in rows `targets` (the selection when `i` is in it, else `i`) */
  onMenu: (at: MenuAnchor, ids: number[], i: number, opener: HTMLElement | null, targets: number[]) => void;
  /** the # cell (default: position) */
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  /** group heads (album discs): the head is drawn above row `at` */
  heads?: { at: number; node: ReactNode }[];
  /** 1.3 album group rows (Artist › All songs, CR-25): heads are 56 (--control-lg + --space-400), not a disc heading */
  groupHeads?: boolean;
  addedLabel?: string;
  addedOf?: (row: TrackRow) => ReactNode;
  /** rating column editable / 1–5 keys: set ratings here (default: the library rate helper) */
  rate?: (rows: TrackState[], n: number) => void;
  /** after the title (a format badge on mixed albums) */
  titleExtra?: (row: TrackRow) => ReactNode;
  /** pointer down on a row: start a drag (playlist reorder, tracks to a playlist) */
  onDragStart?: (e: PointerEvent, ids: number[], i: number, targets: number[]) => void;
  /** drag handle in the # cell (playlist Custom order) and drop targets for `dropList` */
  grip?: boolean;
  dropList?: string;
  dropAccept?: string;
  /** page keys first (playlist Alt ↑↓, Delete); true = handled */
  onKeyExtra?: (e: KeyboardEvent, focus: number, targets: number[]) => boolean;
  initialFocus?: number;
  onFocusChange?: (i: number) => void;
  apiRef?: MutableRefObject<TrackListApi | null>;
  /** no virtualisation needed and no head stickiness (a short list such as Top tracks) */
  short?: boolean;
  /** columns shown at any width (Home › Recently played keeps its "12 min ago" in a half-width column) */
  keep?: TLCol[];
  /** 1.3 CR-28: the H1 hairline header on artwork rows (Favorites › Loved & rated); tables always have it */
  header?: boolean;
  /** "70 plays" in the plays cell (headerless lists only; Favorites › Top rated, CR-28) */
  playsWord?: boolean;
  /** P5 bar column: the row's share of the leader (0–1) */
  barOf?: (row: TrackRow, i: number) => number;
  /** the plays cell (default: the row's plays); P5 lists give the plays in their period */
  playsOf?: (row: TrackRow, i: number) => ReactNode;
}

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const CHUNK = 8;

const WIDTH: Record<TLCol | "num" | "grip" | "art" | "title" | "more", string> = {
  num: "var(--control-md)",
  grip: "var(--control-lg)",
  art: "var(--art-xs)",
  ["title"]: "minmax(var(--col-title-min), 3fr)",
  artist: "minmax(var(--col-artist-min), 2fr)",
  album: "minmax(var(--col-album-min), 2fr)",
  bar: "minmax(var(--col-album-min), 2fr)",
  added: "var(--col-added-w)",
  last: "var(--col-last-w)",
  rating: "calc(var(--control-xs) * 5)",
  year: "var(--col-year-w)",
  format: "var(--col-format-w)",
  fav: "var(--control-xs)",
  plays: "var(--col-plays-w)",
  time: "var(--col-time-w)",
  more: "var(--control-xs)",
};
const FIXED: Record<string, string[]> = {
  num: ["--control-md"],
  grip: ["--control-lg"],
  art: ["--art-xs"],
  ["title"]: ["--col-title-min"],
  artist: ["--col-artist-min"],
  album: ["--col-album-min"],
  bar: ["--col-album-min"],
  added: ["--col-added-w"],
  last: ["--col-last-w"],
  rating: ["--control-xs", "--control-xs", "--control-xs", "--control-xs", "--control-xs"],
  year: ["--col-year-w"],
  format: ["--col-format-w"],
  fav: ["--control-xs"],
  plays: ["--col-plays-w"],
  time: ["--col-time-w"],
  more: ["--control-xs"],
};
/** without a header, date cells say "added 4 Dec 2026" / "played 13 days ago": they get --space-600 more */
const SELF: TLCol[] = ["added", "last"];
const SELF_W = (c: TLCol) => `calc(${WIDTH[c]} + var(--space-600))`;
/** CR-22 W1 container widths (px of the list, not the window) */
const W1_MID = 760;
const W1_WIDE = 1100;

/** The columns shown at `width` (pure: W1 thresholds, then drop from the right until the title fits). */
export function pickCols(pattern: TLPattern, cols: TLCol[], width: number, lead: string[], px: (name: string) => number, keep: readonly TLCol[] = []): TLCol[] {
  const dateCol: TLCol = cols.includes("added") ? "added" : "last";
  const gated: [number, TLCol][] =
    pattern === "tracklist" ? [[W1_MID, "rating"], [W1_MID, "last"]] : pattern === "artwork" ? [[W1_MID, "album"], [W1_WIDE, dateCol]] : [];
  const gatedIds = gated.map((g) => g[1]);
  const on = new Set<TLCol>(cols.filter((c) => !gatedIds.includes(c)));
  // gated columns show only where the host lists them (Album › Columns can turn them off; Favorites › Top rated has
  // no date column, CR-28)
  for (const [at, c] of gated) if ((width >= at || keep.includes(c)) && cols.includes(c)) on.add(c);
  let shown = ORDER.filter((c) => on.has(c));
  const fixed = (k: string) => FIXED[k].reduce((a, v) => a + px(v), 0) + (pattern !== "table" && SELF.includes(k as TLCol) ? px("--space-600") : 0);
  const need = (cs: string[]) => {
    const keys = [...lead, "title", ...cs, "more"];
    return keys.reduce((a, k) => a + fixed(k), 0) + px("--space-300") * keys.length + px("--space-250") + px("--space-100") + px("--space-200") * 2;
  };
  while (width > 0 && need(shown) > width) {
    const drop = [...shown].reverse().find((c) => !KEEP.includes(c) && !keep.includes(c));
    if (!drop) break;
    shown = shown.filter((c) => c !== drop);
  }
  return shown;
}
const NO_HEADS: { at: number; node: ReactNode }[] = [];

export function TrackList(p: TrackListProps) {
  const prefs = usePrefs();
  const ranked = p.pattern === "ranked";
  const art = p.pattern === "artwork" || ranked;
  const header = p.pattern === "table" || !!p.header;
  /** P3 rows: --tl-h-p3 (alias of --row-settings-min); P5: --tl-h-p5 (--control-lg + --space-200); P1 / P2: --row-track.
   *  All follow density, nothing else does. */
  const rowH = useMemo(() => (ranked ? cssPx("--control-lg") + cssPx("--space-200") : cssPx(art ? "--row-settings-min" : "--row-track")), [art, ranked, prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const headH = useMemo(() => (p.groupHeads ? cssPx("--control-lg") + cssPx("--space-400") : cssPx("--disc-heading-h")), [p.groupHeads]);
  const tableRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const count = p.keys.length;
  const [state, setState] = useState(() => start(p.keys, p.content, p.initialFocus));
  // the rows changed: the selection goes with its tracks before anything is drawn
  const st = reconcile(state, p.keys, p.content);
  if (st !== state) setState(st);
  const { focus, sel } = st;
  const put = (x: Partial<ListState>) => setState((s) => ({ ...s, ...x }));
  const focusChange = useRef(p.onFocusChange);
  focusChange.current = p.onFocusChange;
  useEffect(() => focusChange.current?.(focus), [focus]);

  // columns follow the list's own width (W1); only a change of the shown set renders again
  const lead = useMemo(() => [...(p.grip ? ["grip"] : art && !header && !ranked ? [] : ["num"]), ...(art ? ["art"] : [])], [p.grip, art, header, ranked]);
  const colsKey = p.cols.join();
  const keepKey = p.keep?.join() ?? "";
  const [shownKey, setShownKey] = useState(() => pickCols(p.pattern, p.cols, 0, lead, cssPx, p.keep).join());
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setShownKey(pickCols(p.pattern, p.cols, e.contentRect.width, lead, cssPx, p.keep).join()));
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.pattern, colsKey, keepKey, lead, prefs.density]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => (shownKey ? (shownKey.split(",") as TLCol[]) : []), [shownKey]);
  /** artwork rows say "artist · album" under the title once the Album column is gone */
  const narrow = art && !cols.includes("album");
  const template = [...lead.map((k) => WIDTH[k as keyof typeof WIDTH]), WIDTH.title, ...cols.map((c) => ((art || !header) && SELF.includes(c) ? SELF_W(c) : WIDTH[c])), WIDTH.more].join(" ");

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

  const scrollMargin = useScrollMargin(listRef, p.scrollRef, [count > 0, narrow]);
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const onRange = useRef(p.onRange);
  onRange.current = p.onRange;
  const virtualizer = useQuietVirtualizer(
    { count, getScrollElement: () => p.scrollRef.current, estimateSize: (i) => rowH + (headAt.has(i) ? headH : 0), overscan: 12, scrollMargin },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      onRange.current?.(first, last);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, headH, headAt, virtualizer]);
  useEffect(() => {
    onRange.current?.(ranges.get().first, ranges.get().last);
  }, [p.version, count, ranges]);

  const scrollTo = (i: number) => scrollToIndexUnder(virtualizer, i, "auto", gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0);
  if (p.apiRef) p.apiRef.current = {
    focus: () => focus,
    clear: () => put({ sel: new Set(), focus: -1, anchor: -1, lost: -1 }),
    place: (content, keys, f) => setState((s) => place(s, content, keys, f)),
    scrollTo,
  };

  // ---------- selection, keys, menu ----------
  const targets = (i: number) => targetRows(st, i);
  const idsOf = (is: number[]) => is.map((i) => (p.content ? p.content[p.keys[i]] : p.keys[i]));
  const move = (i: number, extend: boolean) => {
    if (!count) return;
    const j = Math.max(0, Math.min(count - 1, i));
    if (extend) put({ focus: j, sel: range(st, st.anchor >= 0 ? st.anchor : j, j) });
    else put({ focus: j, anchor: j, sel: new Set([p.keys[j]]) });
    scrollTo(j);
  };
  const click = (e: MouseEvent, i: number) => {
    const key = p.keys[i];
    if (e.shiftKey && st.anchor >= 0) put({ focus: i, sel: range(st, st.anchor, i) });
    else if (e.ctrlKey || e.metaKey) {
      const s = new Set(sel);
      if (s.has(key)) s.delete(key);
      else s.add(key);
      put({ focus: i, anchor: i, sel: s });
    } else put({ focus: i, anchor: i, sel: new Set([key]) });
  };
  const menu = (at: MenuAnchor, i: number, opener: HTMLElement | null) => {
    if (!p.getRow(i)) return;
    const ts = targets(i);
    put(sel.has(p.keys[i]) ? { focus: i } : { focus: i, anchor: i, sel: new Set([p.keys[i]]) });
    p.onMenu(at, idsOf(ts), i, opener ?? gridRef.current, ts);
  };
  const rateRows = (rows: TrackState[], n: number) => {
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
    if (k === "ArrowDown") move(stepFrom(st, 1), e.shiftKey);
    else if (k === "ArrowUp") move(stepFrom(st, -1), e.shiftKey);
    else if (k === "PageDown") move(stepFrom(st, pageRows()), e.shiftKey);
    else if (k === "PageUp") move(stepFrom(st, -pageRows()), e.shiftKey);
    else if (k === "Home") move(0, e.shiftKey);
    else if (k === "End") move(count - 1, e.shiftKey);
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === "a") put({ sel: new Set(p.keys) });
    else if (k === "Escape" && sel.size) put({ sel: new Set() });
    else if (k === "Enter" && focus >= 0) p.onPlay(focus);
    else if (n !== null && focus >= 0) {
      const ts = targets(focus);
      void targetStates(idsOf(ts), ts.map(p.getRow)).then((rows) => rateRows(rows, n));
    }
    else if ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && focus >= 0) {
      void targetStates(idsOf([focus]), [p.getRow(focus)]).then(([r]) => {
        if (r && actions.available && !r.offline) void setFavorites("track", [r.id], !isFav("track", r.id, r.favorite));
      });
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
      const ts = targets(i);
      p.onDragStart(e, idsOf(ts), i, ts);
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
    <div role="columnheader" className="tm-hcell t-label tm-sr">
      <span className="tm-sr-only">{label}</span>
    </div>
  );
  const hc = (label: string, end?: boolean) => <div role="columnheader" className={`tm-hcell t-label${end ? " tm-end" : ""}`}>{label}</div>;
  const LABEL: Record<TLCol, () => ReactNode> = {
    artist: () => hc(t("col.artist")),
    album: () => hc(t("col.album")),
    bar: () => sr(t("col.plays")),
    added: () => hc(p.addedLabel ?? t("pl.col.added")),
    last: () => hc(t("col.lastPlayed")),
    rating: () => hc(t("col.rating")),
    year: () => hc(t("col.year"), true),
    format: () => hc(t("detail.format")),
    fav: () => sr(t("col.favorite")),
    plays: () => hc(t("detail.col.plays"), true),
    time: () => hc(t("col.duration"), true),
  };
  // cell renderers from the page change every render: called through a ref so rows stay memoised
  const fns = useRef({ numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra, barOf: p.barOf, playsOf: p.playsOf });
  fns.current = { numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra, barOf: p.barOf, playsOf: p.playsOf };
  const has = `${!!p.numberOf}${!!p.addedOf}${!!p.titleExtra}${!!p.barOf}${!!p.playsOf}`;
  const editable = !!p.rate || cols.includes("rating");
  const shape = useMemo<RowShape>(
    () => ({
      id: p.id,
      pattern: p.pattern,
      rowBase: header ? 2 : 1,
      cols,
      narrow,
      grip: !!p.grip,
      drop: !!p.dropList,
      numberOf: p.numberOf ? (r, i) => fns.current.numberOf?.(r, i) : undefined,
      addedOf: p.addedOf ? (r) => fns.current.addedOf?.(r) : undefined,
      titleExtra: p.titleExtra ? (r) => fns.current.titleExtra?.(r) : undefined,
      barOf: p.barOf ? (r, i) => fns.current.barOf?.(r, i) ?? 0 : undefined,
      playsOf: p.playsOf ? (r, i) => fns.current.playsOf?.(r, i) : undefined,
      editable,
      playsWord: !!p.playsWord && !header,
    }),
    [p.id, p.pattern, header, cols, narrow, p.grip, p.dropList, has, editable, p.playsWord], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <div ref={tableRef} className="tm-table tk" data-pattern={p.pattern} data-groups={p.groupHeads || undefined} data-short={p.short || undefined} style={{ "--tm-cols": template } as CSSProperties}>
      <div
        ref={gridRef}
        className="tm-grid"
        role="grid"
        aria-label={p.label}
        aria-rowcount={count + (header ? 1 : 0)}
        aria-multiselectable
        aria-activedescendant={focus >= 0 ? `${p.id}-row-${focus}` : undefined}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => focus < 0 && count > 0 && put({ focus: Math.min(count - 1, Math.max(0, st.lost >= 0 ? st.lost : ranges.get().first)) })}
      >
        {header ? (
          <div className="tm-head" role="row" aria-rowindex={1}>
            {p.grip ? sr(t("pl.handle")) : <div role="columnheader" className="tm-hcell t-label tm-num">{t("col.index")}</div>}
            {art ? sr(t("col.art")) : null}
            {hc(t("col.title"))}
            {cols.map((c) => (
              <Hc key={c}>{LABEL[c]()}</Hc>
            ))}
            {sr(t("col.more"))}
          </div>
        ) : null}
        <div ref={listRef} className="tm-list" data-drop-list={p.dropList} data-drop-accept={p.dropAccept} style={{ blockSize: virtualizer.getTotalSize() }}>
          <Rows ranges={ranges} top={top} headAt={headAt} headH={headH} getRow={p.getRow} version={p.version} focus={focus} keys={p.keys} sel={sel} shape={shape} cb={cb} />
        </div>
      </div>
    </div>
  );
}
const Hc = ({ children }: { children: ReactNode }) => <>{children}</>;

interface RowShape {
  id: string;
  pattern: TLPattern;
  /** aria-rowindex of row 0 (2 under a header) */
  rowBase: number;
  cols: TLCol[];
  /** artwork rows without the Album column: "artist · album" under the title */
  narrow: boolean;
  grip: boolean;
  drop: boolean;
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  addedOf?: (row: TrackRow) => ReactNode;
  titleExtra?: (row: TrackRow) => ReactNode;
  barOf?: (row: TrackRow, i: number) => number;
  playsOf?: (row: TrackRow, i: number) => ReactNode;
  editable: boolean;
  playsWord: boolean;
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
  keys: readonly number[];
  /** selected keys */
  sel: ReadonlySet<number>;
  shape: RowShape;
  cb: RowCallbacks;
}

/** Only this layer re-renders while scrolling (quiet virtualizer). */
const Rows = memo(function Rows({ ranges, top, headAt, headH, getRow, focus, keys, sel, shape, cb }: RowsProps) {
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
        selected={sel.has(keys[i])}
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
  const art = shape.pattern === "artwork" || shape.pattern === "ranked";
  const ranked = shape.pattern === "ranked";
  /** no header row: date cells carry their own label (CR-22 self-labelled cells) */
  const self = shape.rowBase === 1;
  const bars = now ? <EqBars paused={now === "paused"} /> : null;
  const numCell = bars ?? <span className="t-tech tm-index">{shape.numberOf ? shape.numberOf(row, i) : num(i + 1)}</span>;
  const playLabel = active ? t("row.play", { title: row.title }) : "";
  const sub = row.missing ? t("missing.fileNotFound") : shape.narrow ? [row.artist, row.album].filter(Boolean).join(" · ") : (row.artist ?? "");
  const added = (): ReactNode => {
    const v = shape.addedOf ? shape.addedOf(row) : row.addedAt ? formatDate(row.addedAt) : "";
    return self && v && typeof v === "string" ? t("cell.added", { when: v }) : v;
  };
  const last = () => {
    if (!row.lastPlayed) return "";
    const v = relative(row.lastPlayed, Date.now());
    return self ? t("cell.played", { when: v }) : v;
  };
  const cell = (c: TLCol) => {
    switch (c) {
      case "artist":
        return <div key={c} role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.artist ?? ""}</div>;
      case "album":
        return <div key={c} role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.album ?? ""}</div>;
      case "added":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-text">{added()}</div>;
      case "last":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-text">{last()}</div>;
      case "rating":
        return (
          <div key={c} role="gridcell" className="tk-rating">
            <RatingStars value={rating} tabIndex={-1} disabled={!shape.editable || row.missing || row.offline || !actions.available} reason={t("rating.unavailable")} onSet={(v) => cb.rate(row, v)} />
          </div>
        );
      case "year":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end">{row.year ?? ""}</div>;
      case "format":
        return (
          <div key={c} role="gridcell" className="tm-text">
            {row.format ? <span className="tm-badge t-badge" dir="ltr">{row.unsupported ? t("row.cantPlayFormat", { format: row.format }) : row.format}</span> : null}
          </div>
        );
      case "fav":
        return (
          <div key={c} role="gridcell" className="tm-fav">
            {active || fav ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
          </div>
        );
      case "bar":
        return (
          <div key={c} role="gridcell" className="tk-bar" data-lead={i === 0 || undefined} aria-hidden>
            <span style={{ inlineSize: `${Math.max(0, Math.min(1, shape.barOf?.(row, i) ?? 0)) * 100}%` }} />
          </div>
        );
      case "plays":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end">{shape.playsOf ? shape.playsOf(row, i) : row.plays ? (shape.playsWord ? t("cell.plays", { n: row.plays }) : num(row.plays)) : ""}</div>;
      case "time":
        return <div key={c} role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div>;
    }
  };
  return (
    <div
      id={`${shape.id}-row-${i}`}
      role="row"
      aria-rowindex={i + shape.rowBase}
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
      {shape.grip ? (
        <div role="gridcell" className="tm-lead tk-lead">
          <Icon name="grip" size="xs" className="tk-grip" label={t("pl.handle")} />
          {art ? null : numCell}
        </div>
      ) : art && self && !ranked ? null : art ? (
        <div role="gridcell" className="tm-lead tk-lead">{numCell}</div>
      ) : (
        <div role="gridcell" className="tm-lead tk-lead">
          <BoxArt shape="row" active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {numCell}
          </BoxArt>
        </div>
      )}
      {art ? (
        <div role="gridcell" className="tk-art">
          <BoxArt shape="cover" className="tk-cover" active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {row.albumId ? <AlbumArtLive id={row.albumId} px={256} /> : <CoverPlaceholder />}
            {bars && !active ? <span className="tk-now">{bars}</span> : null}
          </BoxArt>
        </div>
      ) : null}
      <div role="gridcell" className="tm-title tk-title">
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        {art ? (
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
        {!art && row.missing ? <span className="t-meta tm-state-note">{t("missing.fileNotFound")}</span> : null}
      </div>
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
