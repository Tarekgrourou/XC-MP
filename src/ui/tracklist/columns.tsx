// The columns of a track list. The lists in TrackList.tsx pick from COLUMNS, drawn in this order; Songs brings its own
// set (pages/songs-columns.tsx): any order, resizable, with sorting in the head.
import type { MouseEvent, PointerEvent, ReactNode } from "react";
import { actions } from "../../library/actions";
import type { TrackRow } from "../../library/types";
import { num, t } from "../../i18n";
import { formatDate, formatTime } from "../../i18n/format";
import { relative } from "../../i18n/relative";
import { FavoriteButton } from "../Favorite";
import type { MenuAnchor } from "../Menu";
import { RatingStars } from "../Rating";

/** P1 table · P2 tracklist · P3 artwork · P5 ranked (1.3 CR-29 Most played: rank · cover · title / sub · bar · plays) */
export type TLPattern = "table" | "tracklist" | "artwork" | "ranked";
/** Optional columns, always drawn in this order. # · title · ⋯ are always there; art comes with the artwork pattern. */
export type TLCol = "artist" | "album" | "added" | "rating" | "last" | "year" | "format" | "bar" | "fav" | "plays" | "time";

export interface RowShape {
  id: string;
  pattern: TLPattern;
  /** aria-rowindex of row 0 (2 under a header) */
  rowBase: number;
  cols: readonly Column[];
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
  /** Songs: what the title cell holds (the playing bars are in it, the number stays), and the row's name */
  title?: ColumnSet["title"];
  rowLabel?: ColumnSet["rowLabel"];
}
export interface RowCallbacks {
  click: (e: MouseEvent, i: number) => void;
  menu: (at: MenuAnchor, i: number, opener: HTMLElement | null) => void;
  play: (i: number) => void;
  drag: (e: PointerEvent, i: number) => void;
  rate: (row: TrackRow, n: number) => void;
}

export interface CellContext {
  row: TrackRow;
  i: number;
  /** hovered or focused */
  active: boolean;
  /** "playing" or "paused" on the player's track */
  now?: string;
  fav: boolean;
  rating: number;
  shape: RowShape;
  cb: RowCallbacks;
}
export interface Column {
  id: string;
  /** the whole grid cell, with `id` as its key */
  cell: (c: CellContext) => ReactNode;
}

/** A list with its own columns and head. `cols`, `title` and `rowLabel` stay the same objects while nothing about them
 *  changes, so rows stay memoised; `template` and `head` may change with every drag of a column edge. */
export interface ColumnSet {
  /** grid tracks for: number · title · cols · ⋯ */
  template: string;
  cols: readonly Column[];
  title: (c: CellContext) => ReactNode;
  rowLabel: (row: TrackRow) => string | undefined;
  head: ReactNode;
  onHeadMenu?: (e: MouseEvent) => void;
  /** the list's width, when it changes */
  onWidth: (width: number) => void;
}

export const srHead = (label: string) => (
  <div role="columnheader" className="tm-hcell t-label tm-sr">
    <span className="tm-sr-only">{label}</span>
  </div>
);
export const headCell = (label: string, end?: boolean) => <div role="columnheader" className={`tm-hcell t-label${end ? " tm-end" : ""}`}>{label}</div>;

interface FixedColumn extends Column {
  id: TLCol;
  width: string;
  /** the tokens its least width is the sum of */
  need: string[];
  /** a date: without a header it says "added 4 Dec 2026" / "played 13 days ago" and gets --space-600 more */
  dated?: boolean;
  /** never dropped when narrow: the fixed trailing slots */
  keep?: boolean;
  head: (addedLabel?: string) => ReactNode;
}
/** no header row: date cells carry their own label (CR-22 self-labelled cells) */
const alone = (s: RowShape) => s.rowBase === 1;

const COLUMNS: FixedColumn[] = [
  {
    id: "artist",
    width: "minmax(var(--col-artist-min), 2fr)",
    need: ["--col-artist-min"],
    head: () => headCell(t("col.artist")),
    cell: ({ row }) => <div key="artist" role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.artist ?? ""}</div>,
  },
  {
    id: "album",
    width: "minmax(var(--col-album-min), 2fr)",
    need: ["--col-album-min"],
    head: () => headCell(t("col.album")),
    cell: ({ row }) => <div key="album" role="gridcell" className="t-body meta tm-sub tm-text" dir="auto">{row.album ?? ""}</div>,
  },
  {
    id: "added",
    width: "var(--col-added-w)",
    need: ["--col-added-w"],
    dated: true,
    head: (label) => headCell(label ?? t("pl.col.added")),
    cell: ({ row, shape }) => {
      const v = shape.addedOf ? shape.addedOf(row) : row.addedAt ? formatDate(row.addedAt) : "";
      return <div key="added" role="gridcell" className="t-tech tm-sub tm-text">{alone(shape) && v && typeof v === "string" ? t("cell.added", { when: v }) : v}</div>;
    },
  },
  {
    id: "rating",
    width: "calc(var(--control-xs) * 5)",
    need: ["--control-xs", "--control-xs", "--control-xs", "--control-xs", "--control-xs"],
    head: () => headCell(t("col.rating")),
    cell: ({ row, rating, shape, cb }) => (
      <div key="rating" role="gridcell" className="tk-rating">
        <RatingStars value={rating} tabIndex={-1} disabled={!shape.editable || row.missing || row.offline || !actions.available} reason={t("rating.unavailable")} onSet={(v) => cb.rate(row, v)} />
      </div>
    ),
  },
  {
    id: "last",
    width: "var(--col-last-w)",
    need: ["--col-last-w"],
    dated: true,
    head: () => headCell(t("col.lastPlayed")),
    cell: ({ row, shape }) => {
      const v = row.lastPlayed ? relative(row.lastPlayed, Date.now()) : "";
      return <div key="last" role="gridcell" className="t-tech tm-sub tm-text">{v && alone(shape) ? t("cell.played", { when: v }) : v}</div>;
    },
  },
  {
    id: "year",
    width: "var(--col-year-w)",
    need: ["--col-year-w"],
    head: () => headCell(t("col.year"), true),
    cell: ({ row }) => <div key="year" role="gridcell" className="t-tech tm-sub tm-end">{row.year ?? ""}</div>,
  },
  {
    id: "format",
    width: "var(--col-format-w)",
    need: ["--col-format-w"],
    head: () => headCell(t("detail.format")),
    cell: ({ row }) => (
      <div key="format" role="gridcell" className="tm-text">
        {row.format ? <span className="tm-badge t-badge" dir="ltr">{row.unsupported ? t("row.cantPlayFormat", { format: row.format }) : row.format}</span> : null}
      </div>
    ),
  },
  {
    id: "bar",
    width: "minmax(var(--col-album-min), 2fr)",
    need: ["--col-album-min"],
    head: () => srHead(t("col.plays")),
    cell: ({ row, i, shape }) => (
      <div key="bar" role="gridcell" className="tk-bar" data-lead={i === 0 || undefined} aria-hidden>
        <span style={{ inlineSize: `${Math.max(0, Math.min(1, shape.barOf?.(row, i) ?? 0)) * 100}%` }} />
      </div>
    ),
  },
  {
    id: "fav",
    width: "var(--control-xs)",
    need: ["--control-xs"],
    keep: true,
    head: () => srHead(t("col.favorite")),
    cell: ({ row, active, fav }) => (
      <div key="fav" role="gridcell" className="tm-fav">
        {active || fav ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
      </div>
    ),
  },
  {
    id: "plays",
    width: "var(--col-plays-w)",
    need: ["--col-plays-w"],
    head: () => headCell(t("detail.col.plays"), true),
    cell: ({ row, i, shape }) => (
      <div key="plays" role="gridcell" className="t-tech tm-sub tm-end tk-plays">
        {shape.playsOf ? shape.playsOf(row, i) : row.plays ? (shape.playsWord ? t("cell.plays", { n: row.plays }) : num(row.plays)) : ""}
      </div>
    ),
  },
  {
    id: "time",
    width: "var(--col-time-w)",
    need: ["--col-time-w"],
    keep: true,
    head: () => headCell(t("col.duration"), true),
    cell: ({ row }) => <div key="time" role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div>,
  },
];
const byId = new Map(COLUMNS.map((c) => [c.id, c]));
export const columnsOf = (ids: readonly TLCol[]): FixedColumn[] => ids.map((id) => byId.get(id)!);

/** The cells that are not columns, before and after them. */
const FRAME = {
  num: ["var(--control-md)", "--control-md"],
  grip: ["var(--control-lg)", "--control-lg"],
  art: ["var(--art-xs)", "--art-xs"],
  ["title"]: ["minmax(var(--col-title-min), 3fr)", "--col-title-min"],
  more: ["var(--control-xs)", "--control-xs"],
} as const;
export type LeadCell = "num" | "grip" | "art";

/** grid-template-columns; `labelled`: date cells say what they are (no header, or artwork rows) */
export const templateOf = (lead: readonly LeadCell[], cols: readonly TLCol[], labelled: boolean): string =>
  [...lead.map((k) => FRAME[k][0]), FRAME.title[0], ...columnsOf(cols).map((c) => (labelled && c.dated ? `calc(${c.width} + var(--space-600))` : c.width)), FRAME.more[0]].join(" ");

/** CR-22 W1 container widths (px of the list, not the window) */
const W1_MID = 760;
const W1_WIDE = 1100;

/** The columns shown at `width` (pure: W1 thresholds, then drop from the right until the title fits). */
export function pickCols(pattern: TLPattern, cols: readonly TLCol[], width: number, lead: readonly LeadCell[], px: (name: string) => number, keep: readonly TLCol[] = []): TLCol[] {
  const dateCol: TLCol = cols.includes("added") ? "added" : "last";
  const gated: [number, TLCol][] =
    pattern === "tracklist" ? [[W1_MID, "rating"], [W1_MID, "last"]] : pattern === "artwork" ? [[W1_MID, "album"], [W1_WIDE, dateCol]] : [];
  const gatedIds = gated.map((g) => g[1]);
  const on = new Set<TLCol>(cols.filter((c) => !gatedIds.includes(c)));
  // gated columns show only where the host lists them (Album › Columns can turn them off; Favorites › Top rated has
  // no date column, CR-28)
  for (const [at, c] of gated) if ((width >= at || keep.includes(c)) && cols.includes(c)) on.add(c);
  let shown = COLUMNS.filter((c) => on.has(c.id));
  const need = () => {
    const frame = [...lead, "title" as const, "more" as const].reduce((a, k) => a + px(FRAME[k][1]), 0);
    const own = shown.reduce((a, c) => a + c.need.reduce((b, v) => b + px(v), 0) + (pattern !== "table" && c.dated ? px("--space-600") : 0), 0);
    return frame + own + px("--space-300") * (lead.length + shown.length + 2) + px("--space-250") + px("--space-100") + px("--space-200") * 2;
  };
  while (width > 0 && need() > width) {
    const drop = [...shown].reverse().find((c) => !c.keep && !keep.includes(c.id));
    if (!drop) break;
    shown = shown.filter((c) => c !== drop);
  }
  return shown.map((c) => c.id);
}
