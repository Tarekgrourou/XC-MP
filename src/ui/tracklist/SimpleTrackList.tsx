// A TrackList over rows the page already holds (Album, Artist top tracks, Favorites Top rated): plays the list in its
// order, the shared row menu (one row or the selection), Properties, and optionally drags the rows out as tracks
// (to a playlist in the sidebar).
import { useState, type ReactNode, type RefObject } from "react";
import { actions } from "../../library/actions";
import type { GenreRef } from "../../library/browse";
import { player } from "../../library/player";
import type { TrackRow } from "../../library/types";
import { t } from "../../i18n";
import { PropertiesDialog } from "../../pages/PropertiesDialog";
import { trackGenres } from "../../pages/browse/genre-menu";
import { beginDrag } from "../drag";
import { Menu, type MenuAnchor } from "../Menu";
import { trackMenu, type TrackMenuOpts } from "./track-menu";
import { TrackList, type TLCol, type TLPattern } from "./TrackList";
import { useEffect, useRef } from "react";
import { details } from "../../library/details";

/** A long id list whose rows load in blocks as they scroll into view (`useIdRows`). */
export interface IdRows {
  ids: number[];
  getRow: (i: number) => TrackRow | undefined;
  version: unknown;
  onRange: (first: number, last: number) => void;
}
const BLOCK = 200;
/** Rows for `ids`, loaded 200 at a time around the visible range; a new `ids` array starts over. */
export function useIdRows(ids: number[]): IdRows {
  const blocks = useRef(new Map<number, (TrackRow | undefined)[]>());
  const pending = useRef(new Set<number>());
  const [version, setVersion] = useState(0);
  useEffect(() => {
    blocks.current = new Map();
    pending.current = new Set();
    setVersion((v) => v + 1);
  }, [ids]);
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const onRange = (first: number, last: number) => {
    for (let b = Math.floor(Math.max(0, first - BLOCK / 4) / BLOCK); b <= Math.floor(Math.min(ids.length - 1, last + BLOCK / 2) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const map = blocks.current;
      const slice = ids.slice(b * BLOCK, (b + 1) * BLOCK);
      void details.rows(slice).then((rows) => {
        if (map !== blocks.current) return;
        // by id: a track gone since the ids were read leaves a gap, not a shifted block
        const byId = new Map(rows.map((r) => [r.id, r]));
        map.set(b, slice.map((id) => byId.get(id)));
        setVersion((v) => v + 1);
      });
    }
  };
  return { ids, getRow, version, onRange };
}

export function SimpleTrackList(p: {
  id: string;
  label: string;
  pattern: TLPattern;
  cols: TLCol[];
  /** the rows, or `source` for long lists whose rows load by block (1.3 Recently added) */
  tracks?: TrackRow[];
  source?: IdRows;
  /** the queue's source name */
  context: string;
  scrollRef: RefObject<HTMLElement | null>;
  numberOf?: (row: TrackRow, i: number) => ReactNode;
  /** the "added" column's header and value (Playlist: Added; Habits: Last played) */
  addedLabel?: string;
  addedOf?: (row: TrackRow) => ReactNode;
  heads?: { at: number; node: ReactNode }[];
  titleExtra?: (row: TrackRow) => ReactNode;
  menu?: Omit<TrackMenuOpts, "onProps" | "genres" | "done">;
  rate?: (rows: TrackRow[], n: number) => void;
  dragOut?: boolean;
  short?: boolean;
  keep?: TLCol[];
  /** "70 plays" in the plays cell (Favorites › Top rated, CR-28) */
  playsWord?: boolean;
  /** P5 ranked rows (Most played): the bar and the plays in the period */
  barOf?: (row: TrackRow, i: number) => number;
  playsOf?: (row: TrackRow, i: number) => ReactNode;
}) {
  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackRow[]; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const list = p.tracks ?? [];
  const rowAt = (k: number) => (p.source ? p.source.getRow(k) : list[k]);
  const count = p.source ? p.source.ids.length : list.length;
  const playAt = (i: number) => {
    const r = rowAt(i);
    if (!player.available || !r || r.missing || r.unsupported || r.offline) return;
    void player.playIds(
      p.source ? p.source.ids : list.map((x) => x.id),
      i,
      p.context,
    );
  };
  return (
    <>
      <TrackList
        id={p.id}
        label={p.label}
        pattern={p.pattern}
        cols={p.cols}
        count={count}
        getRow={rowAt}
        version={p.source ? p.source.version : list}
        scrollRef={p.scrollRef}
        onRange={p.source?.onRange}
        onPlay={playAt}
        onMenu={(at, ts, _i, opener) => {
          const rows = ts.map(rowAt).filter((r): r is TrackRow => !!r);
          if (!rows.length) return;
          void (rows.length === 1 ? trackGenres(rows[0].id) : Promise.resolve([] as GenreRef[])).then((genres) => setCtx({ at, rows, opener, genres }));
        }}
        numberOf={p.numberOf}
        addedLabel={p.addedLabel}
        addedOf={p.addedOf}
        heads={p.heads}
        titleExtra={p.titleExtra}
        rate={p.rate}
        short={p.short}
        keep={p.keep}
        playsWord={p.playsWord}
        barOf={p.barOf}
        playsOf={p.playsOf}
        onDragStart={
          p.dragOut
            ? (e, ts) => {
                if (!actions.available) return;
                const ids = ts.map((k) => rowAt(k)?.id).filter((x): x is number => x !== undefined);
                beginDrag(e, () => ({ kind: "tracks", label: ids.length > 1 ? t("ctx.heading.many", { n: ids.length }) : (rowAt(ts[0])?.title ?? ""), ids: () => ids }));
              }
            : undefined
        }
      />
      {ctx ? (
        <Menu
          entries={trackMenu(ctx.rows, { ...p.menu, rate: p.rate, onProps: setProps, genres: ctx.genres })}
          anchor={ctx.at}
          label={ctx.rows.length === 1 ? t("ctx.label", { name: ctx.rows[0].title }) : t("ctx.heading.many", { n: ctx.rows.length })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </>
  );
}
