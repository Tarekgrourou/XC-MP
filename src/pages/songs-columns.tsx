// The columns of Songs on the shared list (ui/tracklist): the cells, which columns fit, and the head that sorts,
// resizes (drag an edge, double-click to fit, Shift ← →) and moves them (drag, Ctrl Shift ← →). The set, order, widths
// and sort are saved by all-music-view.ts.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { actions } from "../library/actions";
import { albumHeads } from "../library/browse";
import { setRating } from "../library/rating";
import type { SortKey, SortSpec, TrackRow } from "../library/types";
import { num, t } from "../i18n";
import { formatDate, formatKbps, formatKhz, formatSize, formatTime } from "../i18n/format";
import { EqBars } from "../ui/box";
import { FavoriteButton } from "../ui/Favorite";
import { Icon } from "../ui/Icon";
import { RatingStars } from "../ui/Rating";
import type { CellContext, Column } from "../ui/tracklist/columns";
import { COL, updateCurrent, type ColDef, type ColId, type ViewConfig } from "./all-music-view";

const FIXED_VARS = ["--control-sm", "--col-title-min", "--control-xs", "--col-time-w", "--control-md"];

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
const colMin = (c: ColDef) => cssPx(c.min) * (c.span ?? 1);
const colMax = (c: ColDef) => colMin(c) * 4;
const clampWidth = (c: ColDef, w: number) => Math.min(colMax(c), Math.max(colMin(c), w));
const isRtl = () => document.documentElement.dir === "rtl";

const track = (c: ColDef, w: number | undefined) =>
  w ? `${w}px` : c.flex ? `minmax(var(${c.min}), ${c.flex}fr)` : c.span ? `calc(var(${c.w}) * ${c.span})` : `var(${c.w})`;

/** Columns that don't fit `width` go by priority (COLS.p). */
function fitting(ids: ColId[], widths: ViewConfig["widths"], width: number): ColId[] {
  if (!width) return ids;
  const gap = cssPx("--space-300");
  const pad = cssPx("--space-250") + cssPx("--space-100");
  const need = (c: ColDef[]) =>
    pad + FIXED_VARS.reduce((s, v) => s + cssPx(v), 0) + c.reduce((s, x) => s + (widths[x.id] ?? colMin(x)), 0) + gap * (FIXED_VARS.length + c.length - 1);
  let cols = ids.map((id) => COL[id]);
  while (cols.length && need(cols) > width) {
    const lowest = cols.reduce((a, b) => (b.p < a.p ? b : a));
    cols = cols.filter((c) => c !== lowest);
  }
  return cols.map((c) => c.id);
}

// ---------- cells: only metadata the library has is shown; empty cells stay blank ----------
const basename = (p: string) => p.slice(Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")) + 1);
const text = (id: ColId, of: (r: TrackRow) => string | undefined): Column => ({
  id,
  cell: ({ row }) => (
    <div key={id} role="gridcell" data-col={id} className="t-body meta tm-text tm-sub" dir="auto">
      {of(row) ?? ""}
    </div>
  ),
});
const tech = (id: ColId, of: (r: TrackRow) => string | undefined): Column => ({
  id,
  cell: ({ row }) => (
    <div key={id} role="gridcell" data-col={id} className={`t-tech tm-sub tm-text ${COL[id].end ? "tm-end" : ""}`}>
      <span dir="ltr">{of(row) ?? ""}</span>
    </div>
  ),
});
const FormatBadge = ({ row }: { row: TrackRow }) =>
  row.unsupported ? (
    <span className="tm-badge tm-badge-warn t-badge">{row.format ? t("row.cantPlayFormat", { format: row.format }) : t("row.cantPlay")}</span>
  ) : row.format ? (
    <span className="tm-badge t-badge" dir="ltr">{row.format}</span>
  ) : null;

// ---------- Grouped (1.4 CR-41, CR-42): the album heading above the rows says the album and its format ----------
/** The heading's facts, on their way at first. */
function useHead(row: TrackRow) {
  const id = row.albumId ?? 0;
  const head = useSyncExternalStore(albumHeads.subscribe, () => albumHeads.get(id));
  useEffect(() => {
    if (!head) albumHeads.want([id]);
  }, [head, id]);
  return head;
}
/** The track number from the tags, "2.1" on an album with more than one disc; none in the tags: nothing. */
export function GroupedNumber({ row }: { row: TrackRow }) {
  const head = useHead(row);
  if (!row.trackNo || (row.albumId && !head)) return null;
  return <span dir="ltr">{head && head.discs > 1 && row.disc ? `${row.disc}.${row.trackNo}` : row.trackNo}</span>;
}
/** Only a format that differs from the heading's. */
function GroupedFormat({ row }: { row: TrackRow }) {
  const head = useHead(row);
  return row.unsupported || !row.albumId || (head && head.format !== row.format) ? <FormatBadge row={row} /> : null;
}
const GROUPED_FORMAT: Column = {
  id: "format",
  cell: ({ row }) => (
    <div key="format" role="gridcell" data-col="format">
      <GroupedFormat row={row} />
    </div>
  ),
};

const CELL: Record<ColId, Column> = {
  artist: text("artist", (r) => r.artist),
  album: text("album", (r) => r.album),
  genre: text("genre", (r) => r.genre),
  year: tech("year", (r) => (r.year ? String(r.year) : undefined)),
  format: {
    id: "format",
    cell: ({ row }) => (
      <div key="format" role="gridcell" data-col="format">
        <FormatBadge row={row} />
      </div>
    ),
  },
  bitrate: tech("bitrate", (r) => (r.bitrate ? formatKbps(r.bitrate) : undefined)),
  sampleRate: tech("sampleRate", (r) => (r.sampleRate ? formatKhz(r.sampleRate) : undefined)),
  plays: tech("plays", (r) => (r.plays ? num(r.plays) : undefined)),
  added: tech("added", (r) => (r.addedAt ? formatDate(r.addedAt) : undefined)),
  lastPlayed: tech("lastPlayed", (r) => (r.lastPlayed ? formatDate(r.lastPlayed) : undefined)),
  filename: text("filename", (r) => (r.path ? basename(r.path) : undefined)),
  path: tech("path", (r) => r.path),
  size: tech("size", (r) => (r.size ? formatSize(r.size) : undefined)),
  // G2 06: stars when rated; an unrated cell stays empty until the row is hovered or focused
  rating: {
    id: "rating",
    cell: ({ row, rating, active }) => (
      <div key="rating" role="gridcell" data-col="rating" className="tm-rating">
        {rating || active ? (
          <RatingStars value={rating} tabIndex={-1} disabled={!actions.available || row.missing || !!row.offline} reason={t("rating.unavailable")} onSet={(v) => void setRating([row.id], v)} />
        ) : null}
      </div>
    ),
  },
};
/** ♥ (always shown when on, else on the hovered / focused row only) and Time close every row */
const TRAILING: Column[] = [
  {
    id: "fav",
    cell: ({ row, fav, active }) => (
      <div key="fav" role="gridcell" className="tm-fav" data-on={fav || undefined}>
        {fav || active ? <FavoriteButton kind="track" id={row.id} on={row.favorite} name={row.title} size="xs" tabIndex={-1} disabled={!actions.available || row.offline} /> : null}
      </div>
    ),
  },
  { id: "time", cell: ({ row }) => <div key="time" role="gridcell" className="t-tech tm-sub tm-end" dir="ltr">{row.durationSec > 0 ? formatTime(row.durationSec) : ""}</div> },
];

/** The title cell: state icons, title, the playing bars (`bars`: Grouped has them in #), and on a missing file its note with Locate… (S-06). */
export const songTitle = (locate: (row: TrackRow) => void, bars = true) =>
  function SongTitle({ row, now, active }: CellContext) {
    return (
      <>
        {row.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
        {row.offline ? <Icon name="drive" size="sm" className="tm-drive" label={t("row.offline")} /> : null}
        <span className="t-body meta tm-text box-title" dir="auto">{row.title}</span>
        {now && bars ? <EqBars paused={now === "paused"} /> : null}
        {row.missing ? <span className="t-meta tm-state-note">{t("missing.fileNotFound")}</span> : null}
        {row.missing && active ? (
          <button
            type="button"
            className="tm-locate t-meta"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              locate(row);
            }}
          >
            {t("missing.locate")}
          </button>
        ) : null}
      </>
    );
  };

export const songLabel = (row: TrackRow): string | undefined =>
  row.missing ? t("row.aria.missing", { title: row.title }) : row.unsupported ? t("row.aria.unsupported", { title: row.title }) : row.offline ? t("row.aria.offline", { title: row.title }) : undefined;

// ---------- which columns, how wide ----------
/** `grouped`: without Album, which the heading says; the saved columns keep it. */
export function useSongColumns(cfg: ViewConfig, grouped: boolean) {
  const [width, setWidth] = useState(0);
  // live width while dragging a column edge (committed on release)
  const [drag, setDrag] = useState<{ id: ColId; w: number } | null>(null);
  const widths = useMemo(() => (drag ? { ...cfg.widths, [drag.id]: drag.w } : cfg.widths), [cfg.widths, drag]);
  const wanted = useMemo(() => (grouped ? cfg.cols.filter((c) => c !== "album") : cfg.cols), [cfg.cols, grouped]);
  const key = useMemo(() => fitting(wanted, widths, width).join(), [wanted, widths, width]);
  const shown = useMemo(() => (key ? (key.split(",") as ColId[]) : []), [key]);
  const cols = useMemo<Column[]>(() => [...shown.map((id) => (grouped && id === "format" ? GROUPED_FORMAT : CELL[id])), ...TRAILING], [shown, grouped]);
  const dropped = useMemo(() => wanted.filter((id) => !shown.includes(id)), [wanted, shown]);
  const template = ["var(--control-sm)", "minmax(var(--col-title-min), 2fr)", ...shown.map((id) => track(COL[id], widths[id])), "var(--control-xs)", "var(--col-time-w)", "var(--control-md)"].join(" ");
  return { shown, dropped, cols, template, onWidth: setWidth, onDrag: useCallback((id: ColId | null, w = 0) => setDrag(id ? { id, w } : null), []) };
}

const saveWidth = (cfg: ViewConfig, id: ColId, w: number) => updateCurrent({ widths: { ...cfg.widths, [id]: Math.round(clampWidth(COL[id], w)) } });

/** Double-click an edge: the widest rendered cell, or the label. */
function fitColumn(cfg: ViewConfig, id: ColId, table: Element) {
  let w = 0;
  table.querySelectorAll<HTMLElement>(`[data-col="${id}"]`).forEach((el) => {
    // the content's own width: let the cell size to max-content for one measurement
    const prev = el.style.inlineSize;
    el.style.inlineSize = "max-content";
    w = Math.max(w, el.getBoundingClientRect().width);
    el.style.inlineSize = prev;
  });
  if (w) saveWidth(cfg, id, w + cssPx("--space-100"));
}

interface HeadProps {
  cfg: ViewConfig;
  shown: ColId[];
  sort: SortSpec;
  onSort: (key: SortKey) => void;
  /** an edge is being dragged: the width it has now; null when released */
  onDrag: (id: ColId | null, w?: number) => void;
}

/** The cells of the head row. */
export function SongsHead({ cfg, shown, sort, onSort, onDrag }: HeadProps) {
  const moving = useRef<ColId | null>(null);
  /** grouped album artist sorts show on Artist */
  const sorted: SortKey = sort.key === "albumArtist" ? "artist" : sort.key;

  const startResize = (e: ReactPointerEvent<HTMLElement>, id: ColId) => {
    e.preventDefault();
    e.stopPropagation();
    const from = e.currentTarget.parentElement!.getBoundingClientRect().width;
    const x0 = e.clientX;
    const sign = isRtl() ? -1 : 1;
    let w = from;
    const move = (ev: PointerEvent) => {
      w = clampWidth(COL[id], from + (ev.clientX - x0) * sign);
      onDrag(id, Math.round(w));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onDrag(null);
      if (Math.round(w) !== Math.round(from)) saveWidth(cfg, id, w);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, id: ColId) => {
    if (!e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    e.stopPropagation();
    const by = (e.key === "ArrowRight") !== isRtl() ? 1 : -1;
    if (!e.ctrlKey && !e.metaKey) return saveWidth(cfg, id, e.currentTarget.parentElement!.getBoundingClientRect().width + by * cssPx("--space-400"));
    const head = e.currentTarget.closest(".tm-head");
    const list = [...cfg.cols];
    // past the next column that is shown; hidden ones keep their place
    const to = shown[shown.indexOf(id) + by];
    if (to) {
      const at = list.indexOf(to);
      list.splice(list.indexOf(id), 1);
      list.splice(at, 0, id);
      updateCurrent({ cols: list });
    }
    requestAnimationFrame(() => head?.querySelector<HTMLElement>(`[data-head="${id}"]`)?.focus());
  };
  const drop = (on: ColId) => {
    const from = moving.current;
    moving.current = null;
    if (!from || from === on) return;
    const list = cfg.cols.filter((c) => c !== from);
    list.splice(list.indexOf(on), 0, from);
    updateCurrent({ cols: list });
  };

  const plain = (label: string, cls: string) => (
    <div key={label} role="columnheader" className={`tm-hcell t-label ${cls}`}>
      {cls === "tm-sr" ? <span className="tm-sr-only">{label}</span> : label}
    </div>
  );
  const sortable = (key: SortKey, label: string, cls: string, col?: ColId) => (
    <div
      key={key}
      role="columnheader"
      className={`tm-hcell ${cls}`}
      data-col={col}
      aria-sort={sorted === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
      onDragOver={col ? (e) => moving.current && moving.current !== col && e.preventDefault() : undefined}
      onDrop={col ? () => drop(col) : undefined}
    >
      <button
        type="button"
        className="tm-sort t-label"
        data-head={col}
        title={col ? `${t("columns.hint.mouse")} · ${t("columns.hint.keyboard")}` : undefined}
        draggable={!!col}
        onDragStart={col ? () => (moving.current = col) : undefined}
        onDragEnd={() => (moving.current = null)}
        onKeyDown={col ? (e) => onKey(e, col) : undefined}
        onClick={() => onSort(key)}
      >
        <span>{label}</span>
        {sorted === key ? <Icon name="down" size="xs" className={sort.dir === 1 ? "tm-asc" : undefined} /> : null}
      </button>
      {col ? (
        <span
          className="tm-resize"
          aria-hidden
          onPointerDown={(e) => startResize(e, col)}
          onDoubleClick={(e) => fitColumn(cfg, col, e.currentTarget.closest(".tm-table")!)}
          onClick={(e) => e.stopPropagation()}
        />
      ) : null}
    </div>
  );
  return (
    <>
      {plain(t("col.index"), "tm-num")}
      {sortable("title", t("col.title"), "")}
      {shown.map((id) => sortable(id, t(COL[id].label), COL[id].end ? "tm-end" : "", id))}
      {plain(t("col.favorite"), "tm-sr")}
      {sortable("duration", t("col.duration"), "tm-end")}
      {plain(t("col.more"), "tm-sr")}
    </>
  );
}
