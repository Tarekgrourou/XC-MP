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
// Songs (100k rows) uses the same list with three things more: `big` (no key list, "all except these"), `columns` (its
// own cells and head) and `groups` (album heads by the thousand). With `big`, Space selects the focused row, Ctrl Shift
// click adds a range and F is for the whole selection.
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type Dispatch, type KeyboardEvent, type MouseEvent, type MutableRefObject, type PointerEvent, type ReactNode, type RefObject, type SetStateAction } from "react";
import { actions } from "../../library/actions";
import { isFav, setFavorites, toggleFavorites, useFavVersion } from "../../library/collections";
import { player, usePlaying } from "../../library/player";
import { rateTargets, ratingKey, ratingOf, useRatingVersion } from "../../library/rating";
import { targetStates, type TrackState } from "../../library/track-state";
import type { TrackRow } from "../../library/types";
import { num, t } from "../../i18n";
import { usePrefs } from "../../prefs/prefs";
import { AlbumArtLive, CoverPlaceholder } from "../../pages/albums/AlbumArt";
import { BoxArt, EqBars } from "../box";
import { IconButton } from "../controls";
import { Icon } from "../Icon";
import type { MenuAnchor } from "../Menu";
import { barPad, createRangeStore, scrollToIndexUnder, useQuietVirtualizer, useScrollMargin, type RangeStore } from "../quiet-virtual";
import { columnsOf, pickCols, srHead, headCell, templateOf, type CellContext, type ColumnSet, type LeadCell, type RowCallbacks, type RowShape, type TLCol, type TLPattern } from "./columns";
import { has, place, range, reconcile, selectAll, selectMore, selectNone, selectOnly, start, stepFrom, targetKeys, targets as targetRows, toggle, type BigRows, type ListState } from "./selection";
import "../../pages/all-music.css";
import "./tracklist.css";

export type { TLCol, TLPattern };

export interface TrackListApi {
  focus: () => number;
  /** nothing selected, no focused row */
  clear: () => void;
  /** after the user's own move: select these keys and focus this row once the list has this `content` */
  place: (content: readonly number[], sel: ReadonlySet<number>, focus: number) => void;
  scrollTo: (i: number) => void;
  /** select row i and put the keyboard focus on it, in the middle of the view if it is out of sight (not for big lists) */
  show: (i: number) => void;
}

/** A list too long to hold its keys. Its page owns the state, says where rows went when the view changes (selection.ts
 *  `follow`) and works out what the selection is (`selectedKeys`): onMenu and onDragStart get no ids. */
export interface BigList extends BigRows {
  state: readonly [ListState, Dispatch<SetStateAction<ListState>>];
  /** rows arrived: only the rows render again, not the page */
  subscribe: (f: () => void) => () => void;
  getVersion: () => number;
}

/** Heads above rows, drawn only where they are in view. */
export interface Groups {
  /** the rows with a head, ascending */
  starts: readonly number[];
  /** px */
  height: number;
  /** head `n` at `top` px in the list (absolutely positioned) */
  draw: (n: number, top: number) => ReactNode;
  /** heads coming into view */
  want?: (ns: number[]) => void;
}

interface TrackListProps {
  /** DOM id prefix (row ids `${id}-row-${i}`) */
  id: string;
  label: string;
  pattern: TLPattern;
  /** the page's columns; W1 columns (P2 Rating, Last played; P3 Album, Added / Last played) follow the width */
  cols?: TLCol[];
  /** its own columns and head instead of `cols` */
  columns?: ColumnSet;
  /** One key per row, for rows not loaded yet too: the track id, or with `content` the item's position in the playlist.
   *  The selection, the focused row and the Shift anchor follow the key when the rows change (selection.ts). */
  keys?: readonly number[];
  /** instead of `keys` */
  big?: BigList;
  /** a playlist (a track can be in it twice): the track ids by position; a change clears the selection */
  content?: readonly number[];
  getRow: (i: number) => TrackRow | undefined;
  /** changes when rows load or change: the row layer renders again (`big` has its own) */
  version?: unknown;
  scrollRef: RefObject<HTMLElement | null>;
  /** visible range (block loading, scroll memory) */
  onRange?: (first: number, last: number, direction: "forward" | "backward" | null) => void;
  onPlay: (i: number) => void;
  /** the row menu for the tracks `ids` in rows `targets` (the selection when `i` is in it, else `i`) */
  onMenu: (at: MenuAnchor, ids: number[], i: number, opener: HTMLElement | null, targets: number[]) => void;
  /** the # cell (default: position) */
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  /** group heads (album discs): the head is drawn above row `at` */
  heads?: { at: number; node: ReactNode }[];
  /** instead of `heads` */
  groups?: Groups;
  /** between the head and the rows (nothing matches) */
  empty?: ReactNode;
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
const wordPx = (name: string) => cssPx(name === "--col-plays-w" ? "--col-plays-word-w" : name);
const CHUNK = 8;
const OVERSCAN = 12;

const NO_KEYS: readonly number[] = [];
const NO_COLS: TLCol[] = [];
const NEVER = () => () => {};
const ZERO = () => 0;

/** How many of the ascending `starts` are at or before `i`. */
function countUpTo(starts: readonly number[], i: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (starts[m] <= i) lo = m + 1;
    else hi = m;
  }
  return lo;
}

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
  const big = p.big;
  const allKeys = p.keys ?? NO_KEYS;
  const count = big ? big.count : allKeys.length;
  const own = useState(() => start(allKeys, p.content, p.initialFocus));
  const [state, setState] = big?.state ?? own;
  // the rows changed: the selection goes with its tracks before anything is drawn
  const st = big ? state : reconcile(state, allKeys, p.content);
  if (st !== state) setState(st);
  const { focus, sel } = st;
  const put = (x: Partial<ListState>) => setState((s) => ({ ...s, ...x }));
  const focusChange = useRef(p.onFocusChange);
  focusChange.current = p.onFocusChange;
  useEffect(() => focusChange.current?.(focus), [focus]);

  // columns follow the list's own width (W1); only a change of the shown set renders again
  const lead = useMemo<LeadCell[]>(() => [...(p.grip ? ["grip" as const] : art && !header && !ranked ? [] : ["num" as const]), ...(art ? ["art" as const] : [])], [p.grip, art, header, ranked]);
  const wanted = p.cols ?? NO_COLS;
  /** "190 plays" instead of "190" needs the wider column (F-6) */
  const playsWord = !!p.playsWord && !header;
  const px = playsWord ? wordPx : cssPx;
  const colsKey = wanted.join();
  const keepKey = p.keep?.join() ?? "";
  const [shownKey, setShownKey] = useState(() => pickCols(p.pattern, wanted, 0, lead, px, p.keep).join());
  const onWidth = useRef(p.columns?.onWidth);
  onWidth.current = p.columns?.onWidth;
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (onWidth.current) onWidth.current(e.contentRect.width);
      else setShownKey(pickCols(p.pattern, wanted, e.contentRect.width, lead, px, p.keep).join());
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.pattern, colsKey, keepKey, lead, prefs.density, px]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => (shownKey ? (shownKey.split(",") as TLCol[]) : []), [shownKey]);
  /** artwork rows say "artist · album" under the title once the Album column is gone */
  const narrow = art && !cols.includes("album");
  const template = p.columns?.template ?? templateOf(lead, cols, art || !header);

  // group heads: rows move down by one head height per head above them
  const groups = useMemo<Groups | null>(() => {
    if (p.groups) return p.groups;
    if (!p.heads?.length) return null;
    const heads = [...p.heads].sort((a, b) => a.at - b.at);
    return {
      starts: heads.map((h) => h.at),
      height: headH,
      draw: (n, y) => (
        <div key={`h${heads[n].at}`} role="row" className="tk-head-row" style={{ translate: `0 ${y}px` }}>
          <div role="rowheader" className="tk-head-cell">
            {heads[n].node}
          </div>
        </div>
      ),
    };
  }, [p.groups, p.heads, headH]);
  const startsAt = useMemo(() => {
    const f = new Uint8Array(count);
    groups?.starts.forEach((i) => (f[i] = 1));
    return f;
  }, [groups, count]);
  const groupH = groups?.height ?? 0;

  const scrollMargin = useScrollMargin(listRef, p.scrollRef, [count > 0, narrow]);
  const ranges = useMemo(() => createRangeStore(CHUNK), []);
  const onRange = useRef(p.onRange);
  onRange.current = p.onRange;
  const virtualizer = useQuietVirtualizer(
    { count, getScrollElement: () => p.scrollRef.current, estimateSize: (i) => rowH + (startsAt[i] ? groupH : 0), overscan: OVERSCAN, scrollMargin },
    (v) => {
      const vi = v.getVirtualItems();
      const first = vi[0]?.index ?? 0;
      const last = vi[vi.length - 1]?.index ?? -1;
      ranges.set(first, last, v.options.count);
      onRange.current?.(first, last, v.scrollDirection);
    },
  );
  useEffect(() => virtualizer.measure(), [rowH, groupH, startsAt, virtualizer]);
  useEffect(() => {
    onRange.current?.(ranges.get().first, ranges.get().last, null);
  }, [p.version, count, ranges]);

  const scrollTo = (i: number) => scrollToIndexUnder(virtualizer, i, "auto", (gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0) + barPad(listRef.current));
  if (p.apiRef) p.apiRef.current = {
    focus: () => focus,
    clear: () => put({ sel: new Set(), focus: -1, anchor: -1, lost: -1 }),
    place: (content, keys, f) => setState((s) => place(s, content, keys, f)),
    scrollTo,
    show: (i) => {
      const el = p.scrollRef.current;
      const at = virtualizer.measurementsCache[i];
      if (!el || !at) return;
      const head = (gridRef.current?.querySelector<HTMLElement>(".tm-head")?.offsetHeight ?? 0) + barPad(listRef.current);
      if (at.start < el.scrollTop + head || at.end > el.scrollTop + el.clientHeight) el.scrollTop = (at.start + at.end - el.clientHeight) / 2;
      gridRef.current?.focus({ preventScroll: true });
      put({ focus: i, anchor: i, sel: new Set([allKeys[i]]) }); // after the focus, which picks a row itself
    },
  };

  // ---------- selection, keys, menu ----------
  const targets = (i: number) => targetRows(st, i);
  const idsOf = (is: number[]) => is.map((i) => (p.content ? p.content[allKeys[i]] : allKeys[i]));
  // big lists ask for keys they don't have; an answer that comes after the next click or key is dropped
  const asked = useRef(0);
  const pickLater = (from: number, to: number, more: boolean) => {
    const n = ++asked.current;
    void big!.keys(Math.min(from, to), Math.max(from, to) + 1).then((ks) => n === asked.current && setState((s) => (more ? selectMore(s, ks) : selectOnly(s, ks))));
  };
  const pickBig = (f: (s: ListState) => ListState) => {
    asked.current++;
    setState(f);
  };
  /** row `j` alone, focused and the anchor */
  const pickRow = (j: number) => {
    const key = big!.keyAt(j);
    if (key === undefined) {
      put({ focus: j, anchor: j });
      pickLater(j, j, false);
    } else pickBig((s) => ({ ...selectOnly(s, [key]), focus: j, anchor: j }));
  };
  const move = (i: number, extend: boolean) => {
    if (!count) return;
    const j = Math.max(0, Math.min(count - 1, i));
    if (big) {
      if (extend && st.anchor >= 0) {
        put({ focus: j });
        pickLater(st.anchor, j, false);
      } else pickRow(j);
    } else if (extend) put({ focus: j, sel: range(st, st.anchor >= 0 ? st.anchor : j, j) });
    else put({ focus: j, anchor: j, sel: new Set([allKeys[j]]) });
    scrollTo(j);
  };
  const click = (e: MouseEvent, i: number) => {
    if (big) {
      gridRef.current?.focus({ preventScroll: true });
      const key = big.keyAt(i);
      const ctrl = e.ctrlKey || e.metaKey;
      if (key === undefined) return;
      if (e.shiftKey && st.anchor >= 0) {
        put({ focus: i });
        pickLater(st.anchor, i, ctrl);
      } else if (ctrl) pickBig((s) => ({ ...toggle(s, key), focus: i, anchor: i }));
      else pickRow(i);
      return;
    }
    const key = allKeys[i];
    if (e.shiftKey && st.anchor >= 0) put({ focus: i, sel: range(st, st.anchor, i) });
    else if (e.ctrlKey || e.metaKey) {
      const s = new Set(sel);
      if (s.has(key)) s.delete(key);
      else s.add(key);
      put({ focus: i, anchor: i, sel: s });
    } else put({ focus: i, anchor: i, sel: new Set([key]) });
  };
  const menu = (at: MenuAnchor, i: number, opener: HTMLElement | null) => {
    const row = p.getRow(i);
    if (!row) return;
    if (big) {
      p.onMenu(at, [], i, opener ?? gridRef.current, []);
      return pickBig((s) => ({ ...(has(s, row.id) ? s : selectOnly(s, [row.id])), focus: i, anchor: i }));
    }
    const ts = targets(i);
    put(sel.has(allKeys[i]) ? { focus: i } : { focus: i, anchor: i, sel: new Set([allKeys[i]]) });
    p.onMenu(at, idsOf(ts), i, opener ?? gridRef.current, ts);
  };
  const rateRows = (rows: TrackState[], n: number) => {
    const ok = rows.filter((r) => !r.missing && !r.offline);
    if (!ok.length || !actions.available) return;
    if (p.rate) p.rate(ok, n);
    else rateTargets(n, ok);
  };
  /** Songs: the states of what a key is for; the focused row can be far from the screen and not loaded */
  const bigTargets = async (): Promise<TrackState[]> => {
    const ids = await targetKeys(st, big!, focus);
    return targetStates(ids, ids.length === 1 ? [p.getRow(focus)] : []);
  };
  /** Songs' own keys; true = handled, false = nothing to do (the browser's own action stays), null = as on every list */
  const bigKey = (e: KeyboardEvent): boolean | null => {
    const k = e.key;
    const n = ratingKey(e);
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "a") pickBig(selectAll);
    else if (k === "Escape") pickBig(selectNone);
    else if (k === " ") {
      const key = big!.keyAt(focus);
      if (key === undefined) return false;
      pickBig((s) => toggle(s, key));
    } else if (n !== null || ((k === "f" || k === "F") && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      if (focus < 0 || !actions.available) return false;
      void bigTargets().then((rows) => {
        if (n === null) return rows.length ? toggleFavorites("track", rows) : undefined;
        rateTargets(n, rows.length === 1 ? rows.filter((r) => !r.missing && !r.offline) : rows);
      });
    } else return null;
    return true;
  };
  const pageRows = () => big ? Math.max(1, ranges.get().last - ranges.get().first - 2 * OVERSCAN) : Math.max(1, Math.floor((p.scrollRef.current?.clientHeight ?? 400) / rowH) - 2);
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    // a button reached with Tab (a column head, an album title) keeps its own Enter and Space; those inside rows are out
    // of the Tab order, so there the keys are the row's. Moving to a row takes the focus back from such a button.
    if ((e.target as HTMLElement).closest('button:not([tabindex="-1"])')) {
      if (k === "Enter" || k === " ") return;
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(k)) gridRef.current?.focus({ preventScroll: true });
    }
    if (p.onKeyExtra?.(e, focus, focus >= 0 ? targets(focus) : [])) return e.preventDefault();
    const songs = big ? bigKey(e) : null;
    if (songs !== null) return songs ? e.preventDefault() : undefined;
    const n = ratingKey(e);
    if (k === "ArrowDown") move(stepFrom(st, 1), e.shiftKey);
    else if (k === "ArrowUp") move(stepFrom(st, -1), e.shiftKey);
    else if (k === "PageDown") move(stepFrom(st, pageRows()), e.shiftKey);
    else if (k === "PageUp") move(stepFrom(st, -pageRows()), e.shiftKey);
    else if (k === "Home") move(0, e.shiftKey);
    else if (k === "End") move(count - 1, e.shiftKey);
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && k.toLowerCase() === "a") put({ sel: new Set(allKeys) });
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
      if (big && !el) return;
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

  // cell renderers from the page change every render: called through a ref so rows stay memoised
  const fns = useRef({ numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra, barOf: p.barOf, playsOf: p.playsOf });
  fns.current = { numberOf: p.numberOf, addedOf: p.addedOf, titleExtra: p.titleExtra, barOf: p.barOf, playsOf: p.playsOf };
  const given = `${!!p.numberOf}${!!p.addedOf}${!!p.titleExtra}${!!p.barOf}${!!p.playsOf}`;
  const editable = !!p.rate || cols.includes("rating");
  const drawn = useMemo(() => columnsOf(cols), [cols]);
  const { cols: ownCols, title, rowLabel } = p.columns ?? {};
  const shape = useMemo<RowShape>(
    () => ({
      id: p.id,
      pattern: p.pattern,
      rowBase: header ? 2 : 1,
      cols: ownCols ?? drawn,
      narrow,
      grip: !!p.grip,
      drop: !!p.dropList,
      numberOf: p.numberOf ? (r, i) => fns.current.numberOf?.(r, i) : undefined,
      addedOf: p.addedOf ? (r) => fns.current.addedOf?.(r) : undefined,
      titleExtra: p.titleExtra ? (r) => fns.current.titleExtra?.(r) : undefined,
      barOf: p.barOf ? (r, i) => fns.current.barOf?.(r, i) ?? 0 : undefined,
      playsOf: p.playsOf ? (r, i) => fns.current.playsOf?.(r, i) : undefined,
      editable,
      playsWord,
      title,
      rowLabel,
    }),
    [p.id, p.pattern, header, drawn, ownCols, title, rowLabel, narrow, p.grip, p.dropList, given, editable, playsWord], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <div ref={tableRef} className="tm-table tk" data-pattern={p.pattern} data-groups={p.groupHeads || undefined} data-short={p.short || undefined} data-plays-word={playsWord || undefined} style={{ "--tm-cols": template } as CSSProperties}>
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
        onMouseDown={big ? (e) => e.shiftKey && (e.target as HTMLElement).closest(".tm-row") && e.preventDefault() : undefined}
        onFocus={() => focus < 0 && count > 0 && put({ focus: Math.min(count - 1, Math.max(0, st.lost >= 0 && !big ? st.lost : ranges.get().first)) })}
      >
        {header ? (
          <div className="tm-head" role="row" aria-rowindex={1} onContextMenu={p.columns?.onHeadMenu}>
            {p.columns?.head ?? (
              <>
                {p.grip ? srHead(t("pl.handle")) : <div role="columnheader" className="tm-hcell t-label tm-num">{t("col.index")}</div>}
                {art ? srHead(t("col.art")) : null}
                {headCell(t("col.title"))}
                {drawn.map((c) => (
                  <Fragment key={c.id}>{c.head(p.addedLabel)}</Fragment>
                ))}
                {srHead(t("col.more"))}
              </>
            )}
          </div>
        ) : null}
        {p.empty}
        <div ref={listRef} className="tm-list" data-drop-list={p.dropList} data-drop-accept={p.dropAccept} style={{ blockSize: virtualizer.getTotalSize() }}>
          <Rows ranges={ranges} rowH={rowH} groups={groups} getRow={p.getRow} version={p.version} subscribe={big?.subscribe} getVersion={big?.getVersion} focus={focus} keys={big ? undefined : allKeys} sel={sel} all={st.all} shape={shape} cb={cb} />
        </div>
      </div>
    </div>
  );
}
interface RowsProps {
  ranges: RangeStore;
  rowH: number;
  groups: Groups | null;
  getRow: (i: number) => TrackRow | undefined;
  version: unknown;
  /** a big list: rows arrive without the page rendering */
  subscribe?: BigList["subscribe"];
  getVersion?: BigList["getVersion"];
  focus: number;
  /** none: the track id is the key */
  keys?: readonly number[];
  /** selected keys; with `all`, the ones that are not */
  sel: ReadonlySet<number>;
  all?: boolean;
  shape: RowShape;
  cb: RowCallbacks;
}

/** Only this layer re-renders while scrolling (quiet virtualizer). */
const Rows = memo(function Rows({ ranges, rowH, groups, getRow, subscribe, getVersion, focus, keys, sel, all, shape, cb }: RowsProps) {
  const r = useSyncExternalStore(ranges.subscribe, ranges.get);
  const playing = usePlaying();
  useSyncExternalStore(subscribe ?? NEVER, getVersion ?? ZERO);
  useFavVersion();
  useRatingVersion();
  const big = !keys;

  // S-04 in a big list: rows on their way are blank, and grey bars only after 300 ms
  let waiting = false;
  if (big) for (let i = r.from; i <= r.to && !waiting; i++) waiting = !getRow(i);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return setLate(false);
    const timer = window.setTimeout(() => setLate(true), 300);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  useEffect(() => {
    if (!groups?.want) return;
    const ns: number[] = [];
    for (let n = countUpTo(groups.starts, r.from - 1); n < groups.starts.length && groups.starts[n] <= r.to; n++) ns.push(n);
    groups.want(ns);
  }, [groups, r.from, r.to]);

  const out: ReactNode[] = [];
  const from = Math.max(0, r.from);
  /** heads above row i */
  let n = groups ? countUpTo(groups.starts, from - 1) : 0;
  for (let i = from; i <= r.to; i++) {
    if (groups?.starts[n] === i) {
      out.push(groups.draw(n, i * rowH + n * groups.height));
      n++;
    }
    const y = i * rowH + (groups ? n * groups.height : 0);
    const row = getRow(i);
    if (!row) {
      if (!big) out.push(<div key={`s${i}`} className="tm-row tm-skeleton" style={{ translate: `0 ${y}px` }} aria-hidden />);
      else if (late)
        out.push(
          <div key={i} className="tm-row tm-skeleton" data-row={i} style={{ translate: `0 ${y}px` }} aria-hidden>
            <span />
            <span className="tm-bone" />
            <span className="tm-bone tm-bone-short" />
          </div>,
        );
      else out.push(<div key={i} className="tm-row" data-row={i} style={{ translate: `0 ${y}px` }} role="row" aria-rowindex={i + shape.rowBase} aria-busy />);
      continue;
    }
    const now = row.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
    out.push(
      <Line
        // a big list keeps its row elements when another view brings other tracks
        key={big ? i : `${i}-${row.id}`}
        i={i}
        row={row}
        y={y}
        now={now}
        focused={focus === i}
        selected={sel.has(keys ? keys[i] : row.id) !== !!all}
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
  // a row with a cover has its bars on the cover (CR-60)
  const bars = now && !art ? <EqBars paused={now === "paused"} /> : null;
  const numCell = (shape.title && !shape.numberOf ? null : bars) ?? <span className="t-tech tm-index">{shape.numberOf ? shape.numberOf(row, i) : num(i + 1)}</span>;
  const playLabel = active ? t("row.play", { title: row.title }) : "";
  const cell: CellContext = { row, i, active, now, fav, rating, shape, cb };
  const sub = row.missing ? t("missing.fileNotFound") : shape.narrow ? [row.artist, row.album].filter(Boolean).join(" · ") : (row.artist ?? "");
  return (
    <div
      id={`${shape.id}-row-${i}`}
      role="row"
      aria-rowindex={i + shape.rowBase}
      aria-selected={selected}
      className="tm-row tk-row"
      aria-label={shape.rowLabel?.(row)}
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
      ) : art && shape.rowBase === 1 && !ranked ? null : art ? (
        <div role="gridcell" className="tm-lead tk-lead">{numCell}</div>
      ) : (
        <div role="gridcell" className={shape.title ? "tm-lead" : "tm-lead tk-lead"}>
          <BoxArt shape="row" active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {numCell}
          </BoxArt>
        </div>
      )}
      {art ? (
        <div role="gridcell" className="tk-art">
          <BoxArt shape="cover" className="tk-cover" now={!!now} active={active} playable={playable} play={() => cb.play(i)} label={playLabel}>
            {row.albumId ? <AlbumArtLive id={row.albumId} px={256} /> : <CoverPlaceholder />}
          </BoxArt>
        </div>
      ) : null}
      <div role="gridcell" className="tm-title">
        {shape.title ? (
          shape.title(cell)
        ) : (
          <>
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
          </>
        )}
      </div>
      {shape.cols.map((c) => c.cell(cell))}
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
