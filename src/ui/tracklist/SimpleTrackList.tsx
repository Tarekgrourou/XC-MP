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

export function SimpleTrackList(p: {
  id: string;
  label: string;
  pattern: TLPattern;
  cols: TLCol[];
  tracks: TrackRow[];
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
  /** "70 plays" in the plays cell (Favorites › Top rated, CR-28) */
  playsWord?: boolean;
}) {
  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackRow[]; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const list = p.tracks;
  const playAt = (i: number) => {
    const r = list[i];
    if (!player.available || !r || r.missing || r.unsupported || r.offline) return;
    void player.playIds(
      list.map((x) => x.id),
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
        count={list.length}
        getRow={(i) => list[i]}
        version={list}
        scrollRef={p.scrollRef}
        onPlay={playAt}
        onMenu={(at, ts, i, opener) => {
          const rows = ts.map((k) => list[k]).filter(Boolean);
          void (rows.length === 1 ? trackGenres(list[i].id) : Promise.resolve([] as GenreRef[])).then((genres) => setCtx({ at, rows, opener, genres }));
        }}
        numberOf={p.numberOf}
        addedLabel={p.addedLabel}
        addedOf={p.addedOf}
        heads={p.heads}
        titleExtra={p.titleExtra}
        rate={p.rate}
        short={p.short}
      playsWord={p.playsWord}
        onDragStart={
          p.dragOut
            ? (e, ts) => {
                if (!actions.available) return;
                const ids = ts.map((k) => list[k]?.id).filter((x): x is number => x !== undefined);
                beginDrag(e, () => ({ kind: "tracks", label: ids.length > 1 ? t("ctx.heading.many", { n: ids.length }) : (list[ts[0]]?.title ?? ""), ids: () => ids }));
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
