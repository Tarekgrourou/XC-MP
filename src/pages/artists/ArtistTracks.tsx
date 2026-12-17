// Artist page "All tracks" (CR-09, G4 04; R3 Single): every credited track, virtualized in place in the page scroll,
// with Sort. Rust gives the whole id order (keyed by the sort); rows load in blocks of 200 ids as they come into view.
// Columns: # · Title · Album · ♥ · Plays · Time · ⋯ (TrackList).
import { useEffect, useRef, useState, type RefObject } from "react";
import type { GenreRef } from "../../library/browse";
import { details, type TrackSort } from "../../library/details";
import { player } from "../../library/player";
import type { TrackRow } from "../../library/types";
import { t, type MessageKey } from "../../i18n";
import { actions } from "../../library/actions";
import { Button } from "../../ui/controls";
import { beginDrag } from "../../ui/drag";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { trackMenu } from "../../ui/tracklist/track-menu";
import { TrackList } from "../../ui/tracklist/TrackList";
import { trackGenres } from "../browse/genre-menu";
import { PropertiesDialog } from "../PropertiesDialog";

const BLOCK = 200;

const SORTS: { key: TrackSort; label: MessageKey; dir: 1 | -1 }[] = [
  { key: "album", label: "artist.sort.album", dir: -1 },
  { key: "title", label: "artist.sort.title", dir: 1 },
  { key: "plays", label: "artist.sort.plays", dir: -1 },
  { key: "added", label: "artist.sort.added", dir: -1 },
  { key: "time", label: "artist.sort.time", dir: -1 },
];

export function ArtistTracks({ artistId, name, total, scrollRef, changed }: { artistId: number; name: string; total: number; scrollRef: RefObject<HTMLElement | null>; changed: unknown }) {
  const [sort, setSort] = useState<TrackSort>("album");
  const [ids, setIds] = useState<number[]>([]);
  const blocks = useRef(new Map<number, TrackRow[]>());
  const pending = useRef(new Set<number>());
  const [rowsVersion, bump] = useState(0);
  const sortMenu = useMenu();
  const dir = SORTS.find((s) => s.key === sort)?.dir ?? 1;

  useEffect(() => {
    let live = true;
    void details.artistTracks(artistId, sort, dir).then((x) => {
      if (!live) return;
      blocks.current = new Map();
      pending.current.clear();
      setIds(x);
      bump((v) => v + 1);
    });
    return () => {
      live = false;
    };
  }, [artistId, sort, dir, changed]);

  const count = ids.length;
  const getRow = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(count - 1, to) / BLOCK); b++) {
      if (blocks.current.has(b) || pending.current.has(b)) continue;
      pending.current.add(b);
      const map = blocks.current;
      void details.rows(ids.slice(b * BLOCK, (b + 1) * BLOCK)).then((rows) => {
        pending.current.delete(b);
        if (map !== blocks.current) return;
        map.set(b, rows);
        bump((x) => x + 1);
      });
    }
  };

  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void player.playIds(ids, i, name);
  };
  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackRow[]; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const sortEntries: MenuEntry[] = SORTS.map((s) => ({ id: s.key, checked: s.key === sort, label: t(s.label), onSelect: () => setSort(s.key) }));
  const sortLabel = t(SORTS.find((s) => s.key === sort)?.label ?? "artist.sort.album");

  return (
    <section aria-labelledby="ar-all">
      <div className="dt-section-head">
        <h2 id="ar-all" className="t-heading">
          {t("artist.allTracks", { n: total })}
        </h2>
        <Button variant="ghost" size="sm" className="ar-sort" aria-haspopup="menu" onClick={(e) => sortMenu.openFromButton(e.currentTarget)}>
          {t("artist.sortBy", { key: sortLabel })}
          <Icon name="down" size="xs" />
        </Button>
        {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("artist.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
      </div>
      <TrackList
        id="ar"
        label={t("artist.allTracks", { n: total })}
        pattern="tracklist"
        cols={["album", "fav", "plays", "time"]}
        count={count}
        getRow={getRow}
        version={rowsVersion}
        scrollRef={scrollRef}
        onRange={(a, b) => ensure(a - BLOCK / 4, b + BLOCK / 2)}
        onPlay={playAt}
        onMenu={(at, ts, i, opener) => {
          const rows = ts.map(getRow).filter((r): r is TrackRow => !!r);
          void (rows.length === 1 ? trackGenres(rows[0].id) : Promise.resolve([] as GenreRef[])).then((genres) => setCtx({ at, rows, opener, genres }));
          void i;
        }}
        onDragStart={(e, ts) => {
          if (!actions.available) return;
          const tids = ts.map((k) => ids[k]).filter((x) => x !== undefined);
          beginDrag(e, () => ({ kind: "tracks", label: tids.length > 1 ? t("ctx.heading.many", { n: tids.length }) : (getRow(ts[0])?.title ?? ""), ids: () => tids }));
        }}
      />
      {ctx ? (
        <Menu
          entries={trackMenu(ctx.rows, { onProps: setPropsId, genres: ctx.genres, noArtist: true })}
          anchor={ctx.at}
          label={ctx.rows.length === 1 ? t("ctx.label", { name: ctx.rows[0].title }) : t("ctx.heading.many", { n: ctx.rows.length })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </section>
  );
}
