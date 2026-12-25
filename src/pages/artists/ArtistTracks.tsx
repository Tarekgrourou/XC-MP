// Artist page "All songs" (1.3 D1, CR-25; P2 tracklist): every credited track, virtualized in place in the page scroll,
// with its own Filter and Sort. Rust gives the whole id order (keyed by the sort); rows load in blocks of 200 ids as
// they come into view. In Album order (and while filtering) every block loads up front: album group rows (cover 40 ·
// album · year · N tracks · length · format · ▶) need each row's album. Columns: # · Title · Album · ♥ · Plays · Time.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { GenreRef } from "../../library/browse";
import { details, type TrackSort } from "../../library/details";
import { player } from "../../library/player";
import { targetStates, type TrackState } from "../../library/track-state";
import type { TrackRow } from "../../library/types";
import { t, type MessageKey } from "../../i18n";
import { actions } from "../../library/actions";
import { IconButton } from "../../ui/controls";
import { BarFilter } from "../../ui/CommandBar";
import { navigate } from "../../shell/nav";
import { AlbumArtLive } from "../albums/AlbumArt";
import { formatLength } from "../albums/AlbumTracklist";
import { DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import { beginDrag } from "../../ui/drag";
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

export function ArtistTracks({ artistId, name, total, durationSec, scrollRef, changed }: { artistId: number; name: string; total: number; durationSec?: number; scrollRef: RefObject<HTMLElement | null>; changed: unknown }) {
  const [sort, setSort] = useState<TrackSort>("album");
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLocaleLowerCase();
  const full = sort === "album" || query !== "";
  const [ids, setIds] = useState<number[]>([]);
  const blocks = useRef(new Map<number, (TrackRow | undefined)[]>());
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

  const all = ids.length;
  const rowAt = (i: number) => blocks.current.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  const ensure = (from: number, to: number) => {
    for (let b = Math.floor(Math.max(0, from) / BLOCK); b <= Math.floor(Math.min(all - 1, to) / BLOCK); b++) {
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

  // Album order and filtering need every row: load all blocks once the id order is in
  useEffect(() => {
    if (full && all) ensure(0, all - 1);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = full && all > 0 && Array.from({ length: Math.ceil(all / BLOCK) }, (_, b) => blocks.current.has(b)).every(Boolean);
  // filtered view: indexes into ids (title, album or artist contains the text); the whole list until every row is in,
  // so that a new sort never empties the list (and the selection) for a moment
  const view = useMemo(() => {
    if (!query || !loaded) return null;
    const out: number[] = [];
    for (let i = 0; i < all; i++) {
      const r = rowAt(i);
      if (r && [r.title, r.album, r.artist].some((x) => x?.toLocaleLowerCase().includes(query))) out.push(i);
    }
    return out;
  }, [query, all, loaded, rowsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = view ? view.length : all;
  const at = (i: number) => (view ? view[i] : i);
  const getRow = (i: number) => rowAt(at(i));
  const keys = useMemo(() => (view ? view.map((k) => ids[k]) : ids), [view, ids]);
  const playAt = (i: number) => {
    const r = getRow(i);
    if (!r || r.missing || r.unsupported || r.offline || !player.available) return;
    void player.playIds(keys, i, name);
  };
  // album group rows (Album order only)
  const heads = useMemo(() => {
    if (sort !== "album" || !loaded) return [];
    const out: { at: number; node: ReactNode }[] = [];
    for (let i = 0; i < count; ) {
      const first = getRow(i);
      let j = i + 1;
      while (j < count && getRow(j)?.albumId === first?.albumId) j++;
      const rows = Array.from({ length: j - i }, (_, k) => getRow(i + k)).filter((r): r is TrackRow => !!r);
      out.push({ at: i, node: <GroupHead rows={rows} from={i} ids={keys} name={name} /> });
      i = j;
    }
    return out;
  }, [sort, loaded, count, rowsVersion, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ctx, setCtx] = useState<{ at: MenuAnchor; rows: TrackState[]; head: TrackRow; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [propsId, setPropsId] = useState<number | null>(null);
  const sortEntries: MenuEntry[] = SORTS.map((s) => ({ id: s.key, checked: s.key === sort, label: t(s.label), onSelect: () => setSort(s.key) }));
  const sortLabel = t(SORTS.find((s) => s.key === sort)?.label ?? "artist.sort.album");
  const length = durationSec ? formatLength(durationSec) : null;

  return (
    <DetailSection
      id="ar-all"
      title={t("artist.sec.songs")}
      meta={
        <>
          {total}
          {length ? (
            <>
              {" · "}
              <span dir="ltr">{length}</span>
            </>
          ) : null}
        </>
      }
      controls={
        <>
          <BarFilter value={filter} onChange={setFilter} placeholder={t("artist.filter")} label={t("artist.filter.label", { name })} />
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state} label={t("artist.sortBy", { key: sortLabel })}>
            <span className="tm-tbtn-val">{t("artist.sortBy", { key: sortLabel })}</span>
          </ToolButton>
          {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("artist.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
        </>
      }
    >
      {query && loaded && !count ? <p className="t-meta tl-muted">{t("artist.filter.none")}</p> : null}
      <TrackList
        id="ar"
        label={t("artist.allTracks", { n: total })}
        pattern="tracklist"
        cols={["album", "rating", "last", "fav", "plays", "time"]}
        keys={keys}
        getRow={getRow}
        version={rowsVersion}
        scrollRef={scrollRef}
        onRange={(a, b) => {
          if (!full) ensure(a - BLOCK / 4, b + BLOCK / 2);
        }}
        heads={heads}
        groupHeads
        onPlay={playAt}
        onMenu={(at, picked, i, opener, ts) => {
          const head = getRow(i);
          if (!head) return;
          void Promise.all([targetStates(picked, ts.map(getRow)), picked.length === 1 ? trackGenres(head.id) : []]).then(([rows, genres]) => rows.length && setCtx({ at, rows, head, opener, genres }));
        }}
        onDragStart={(e, tids, i) => {
          if (!actions.available) return;
          beginDrag(e, () => ({ kind: "tracks", label: tids.length > 1 ? t("ctx.heading.many", { n: tids.length }) : (getRow(i)?.title ?? ""), ids: () => tids }));
        }}
      />
      {ctx ? (
        <Menu
          entries={trackMenu(ctx.rows, ctx.head, { onProps: setPropsId, genres: ctx.genres, noArtist: true })}
          anchor={ctx.at}
          label={ctx.rows.length === 1 ? t("ctx.label", { name: ctx.head.title }) : t("ctx.heading.many", { n: ctx.rows.length })}
          onClose={() => setCtx(null)}
          returnFocus={ctx.opener}
        />
      ) : null}
      {propsId !== null ? <PropertiesDialog id={propsId} onClose={() => setPropsId(null)} /> : null}
    </DetailSection>
  );
}

/** Album group row: cover 40 · album (opens it) · year · N tracks · length · format when shared · ▶ plays from here. */
function GroupHead({ rows, from, ids, name }: { rows: TrackRow[]; from: number; ids: number[]; name: string }) {
  const r = rows[0];
  if (!r) return null;
  const sec = rows.reduce((s, x) => s + x.durationSec, 0);
  const format = rows.every((x) => x.format === r.format) ? r.format : undefined;
  const meta = [r.year ? String(r.year) : null, t("album.tracks", { n: rows.length }), formatLength(sec)].filter(Boolean).join(" · ");
  return (
    <div className="ar-group">
      {r.albumId ? <AlbumArtLive id={r.albumId} px={256} className="ar-group-art" title={r.album ?? ""} /> : <span className="ar-group-art" />}
      <span className="ar-group-text">
        <button type="button" className="t-body-strong dt-link" dir="auto" disabled={!r.albumId} onClick={() => r.albumId && navigate("album", { albumId: r.albumId })}>
          {r.album ?? ""}
        </button>
        <span className="t-meta tl-muted">{meta}</span>
      </span>
      {format ? (
        <span className="tm-badge t-badge" dir="ltr">
          {format}
        </span>
      ) : null}
      <IconButton icon="play" size="sm" className="ar-group-play" label={t("row.play", { title: r.album ?? "" })} disabled={!player.available} onClick={() => void player.playIds(ids.slice(from, from + rows.length), 0, name)} />
    </div>
  );
}
