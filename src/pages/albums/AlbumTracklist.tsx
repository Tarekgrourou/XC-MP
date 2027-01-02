// XC-AlbumTracklist: album order (not sortable), track number first, disc headings when > 1 disc, footer.
// Artist only on compilations when it differs; format per row only when the album mixes formats.
// The album peek (E14 P2): # · Title · ♥ · Plays · Time, flowing into 2 or 3 columns when the peek is wide enough
// (2 needs > 6 tracks, 3 needs > 12). The Album page and the Split pane use AlbumTracks (1.3 D1 section).
import { rateFromKey } from "../../library/rating";
import { rateMenuEntries } from "../../library/rate-menu";
import { beginDrag } from "../../ui/drag";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { FavoriteButton } from "../../ui/Favorite";
import { isFav, setFavorites } from "../../library/collections";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import type { TLCol, TrackListApi } from "../../ui/tracklist/TrackList";
import { usePrefs, setPrefs } from "../../prefs/prefs";
import { IconButton } from "../../ui/controls";
import { DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import type { AlbumDetail, AlbumTrack } from "../../library/albums";
import { actions } from "../../library/actions";
import { removeMenuEntries } from "../../library/remove";
import { player, usePlaying } from "../../library/player";
import { num, t, type MessageKey } from "../../i18n";
import { formatTime } from "../../i18n/format";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { PropertiesDialog } from "../PropertiesDialog";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { lengthParts } from "./AlbumArt";
import type { GenreRef } from "../../library/browse";
import { genreEntries, trackGenres } from "../browse/genre-menu";
import { BoxArt, EqBars } from "../../ui/box";

export const formatLength = (sec: number) => {
  const { h, m } = lengthParts(sec);
  return h ? t("length.hmin", { h, m }) : t("length.min", { m });
};

type Block = { kind: "disc"; disc: number; count: number; sec: number } | { kind: "track"; i: number; tr: AlbumTrack };

export function AlbumTracklist({ album, columns: want = 1 }: { album: AlbumDetail; columns?: 1 | 2 | 3 }) {
  const playing = usePlaying();
  const [sel, setSel] = useState(-1);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; tr: AlbumTrack; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const list = album.tracksList;
  const ids = list.map((x) => x.id);
  const playAt = (i: number) => {
    const tr = list[i];
    if (!player.available || !tr || tr.missing || tr.unsupported || tr.offline) return;
    void player.playIds(ids, i, album.title);
  };

  const blocks: Block[] = [];
  list.forEach((tr, i) => {
    const disc = tr.disc ?? 1;
    if (album.discs > 1 && (i === 0 || (list[i - 1].disc ?? 1) !== disc)) {
      const same = list.filter((x) => (x.disc ?? 1) === disc);
      blocks.push({ kind: "disc", disc, count: same.length, sec: same.reduce((s, x) => s + x.durationSec, 0) });
    }
    blocks.push({ kind: "track", i, tr });
  });
  const n = want === 3 && list.length > 12 ? 3 : want >= 2 && list.length > 6 ? 2 : 1;
  const per = Math.ceil(blocks.length / n);
  const columns = Array.from({ length: n }, (_, k) => blocks.slice(k * per, (k + 1) * per)).filter((c) => c.length);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-tl-row]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const go = (j: number) => {
      const r = rows[Math.max(0, Math.min(rows.length - 1, j))];
      r?.focus();
      setSel(Number(r?.dataset.tlRow));
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "Enter" && at >= 0) playAt(Number(rows[at].dataset.tlRow));
    else if (at >= 0 && actions.available && rateFromKey(e, [list[Number(rows[at].dataset.tlRow)]].filter((x) => !x.missing && !x.offline))) {
      /* 1–5 / 0 */
    } else if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && at >= 0 && actions.available) {
      const tr = list[Number(rows[at].dataset.tlRow)];
      void setFavorites("track", [tr.id], !isFav("track", tr.id, tr.favorite));
    }
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && at >= 0) {
      const i = Number(rows[at].dataset.tlRow);
      void trackGenres(list[i].id).then((genres) => setCtx({ ...{ at: { rect: rows[at].getBoundingClientRect(), align: "end" }, tr: list[i], opener: rows[at] }, genres }));
    } else return;
    e.preventDefault();
  };

  const isComp = (tr: AlbumTrack) => album.compilation || (album.artist !== undefined && tr.artist !== undefined && tr.artist !== album.artist);
  const entries = (tr: AlbumTrack, genres: GenreRef[]): MenuEntry[] => {
    const live = player.available && !tr.missing && !tr.unsupported && !tr.offline;
    return [
      { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !live, onSelect: () => void player.add([tr.id], true) },
      { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !live, onSelect: () => void player.add([tr.id], false) },
      playlistMenuEntry(1, [tr.id], tr.offline),
      ...rateMenuEntries([tr], { disabled: tr.missing || tr.offline }),
      { kind: "separator", id: "s1" },
      { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !tr.artistId, onSelect: () => tr.artistId && navigate("artist", { artistId: tr.artistId }) },
      ...genreEntries(genres),
      { kind: "separator", id: "s2" },
      { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !actions.available || tr.missing, onSelect: () => void actions.reveal(tr.id) },
      { kind: "separator", id: "s3" },
      { id: "props", label: t("ctx.properties"), icon: "info", disabled: !actions.available, onSelect: () => setProps(tr.id) },
      ...removeMenuEntries([tr.id], tr),
    ];
  };

  const row = (b: Block) => {
    if (b.kind === "disc") {
      return (
        <div key={`d${b.disc}`} role="row" className="tl-disc">
          <div role="rowheader" className="tl-disc-cell">
            <Icon name="disc" size="sm" />
            <span className="t-label">{t("album.disc", { n: b.disc })}</span>
            <span className="t-meta tl-muted">{t("album.disc.meta", { n: b.count, length: formatLength(b.sec) })}</span>
          </div>
        </div>
      );
    }
    const { i, tr } = b;
    const now = tr.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
    const playable = !tr.missing && !tr.unsupported && !tr.offline;
    return (
      <div
        key={tr.id}
        role="row"
        tabIndex={sel === i || (sel < 0 && i === 0) ? 0 : -1}
        data-tl-row={i}
        className="tl-row"
        aria-selected={sel === i}
        data-playing={now}
        data-box="track"
        data-missing={tr.missing || undefined}
        data-unavailable={tr.unsupported || tr.offline || undefined}
        onClick={() => setSel(i)}
        onDoubleClick={() => playAt(i)}
        onPointerDown={(e) => actions.available && beginDrag(e, () => ({ kind: "tracks", label: tr.title, ids: () => [tr.id] }))}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault();
          setSel(i);
          void trackGenres(tr.id).then((genres) => setCtx({ ...{ at: { x: e.clientX, y: e.clientY }, tr, opener: e.currentTarget as HTMLElement }, genres }));
        }}
      >
        <div role="gridcell" className="tl-lead">
          <BoxArt shape="row" active playable={playable} play={() => playAt(i)} label={t("row.play", { title: tr.title })}>
            <span className="t-tech tl-num">{tr.trackNo ?? i + 1}</span>
          </BoxArt>
        </div>
        <div role="gridcell" className="tl-title">
          {tr.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
          <span className="tl-text">
            <span className="tl-line">
              <span className="t-body tl-ellipsis box-title" dir="auto">{tr.title}</span>
              {now ? <EqBars paused={now === "paused"} /> : null}
            </span>
            {isComp(tr) && tr.artist ? <span className="t-meta tl-muted tl-ellipsis" dir="auto">{tr.artist}</span> : null}
          </span>
          {tr.missing ? <span className="t-meta tm-state-note">{t("missing.fileNotFound")}</span> : null}
        </div>
        {album.mixedFormats ? (
          <div role="gridcell">{tr.format ? <span className="tm-badge t-badge" dir="ltr">{tr.unsupported ? t("row.cantPlayFormat", { format: tr.format }) : tr.format}</span> : null}</div>
        ) : null}
        <div role="gridcell" className="tl-fav">
          <FavoriteButton kind="track" id={tr.id} on={tr.favorite} name={tr.title} size="xs" tabIndex={-1} disabled={!actions.available || tr.offline} />
        </div>
        <div role="gridcell" className="t-tech tl-plays" dir="ltr" title={tr.plays ? t("artist.song.plays", { n: tr.plays }) : undefined}>{tr.plays ? num(tr.plays) : ""}</div>
        <div role="gridcell" className="t-tech tl-time" dir="ltr">{tr.durationSec > 0 ? formatTime(tr.durationSec) : ""}</div>
      </div>
    );
  };

  return (
    <>
      <div className="tl" role="grid" aria-label={t("album.tracklist.label")} aria-rowcount={blocks.length} data-cols={columns.length} data-mixed={album.mixedFormats || undefined} onKeyDown={onKey}>
        {columns.map((c, k) => (
          <div key={k} className="tl-col" role="rowgroup">
            {c.map(row)}
          </div>
        ))}
      </div>
      {ctx ? <Menu entries={entries(ctx.tr, ctx.genres)} anchor={ctx.at} label={t("ctx.label", { name: ctx.tr.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </>
  );
}

type AlbumSort = "track" | "title" | "plays" | "rating" | "last";
const ALBUM_SORTS: { key: AlbumSort; label: MessageKey }[] = [
  { key: "track", label: "album.sort.track" },
  { key: "title", label: "artist.sort.title" },
  { key: "plays", label: "artist.sort.plays" },
  { key: "rating", label: "album.sort.rating" },
  { key: "last", label: "album.sort.last" },
];
const byKey: Record<Exclude<AlbumSort, "track">, (a: AlbumTrack, b: AlbumTrack) => number> = {
  title: (a, b) => a.title.localeCompare(b.title),
  plays: (a, b) => (b.plays ?? 0) - (a.plays ?? 0),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  last: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0),
};

/** Album page "Tracks" section (1.3 D1, CR-23/24; P2 tracklist): the first section, so it carries Sort and Columns.
 *  Disc heads above each disc's first track in Track order; artist under the title only on compilations;
 *  the Format column only when the album mixes formats. Sorting is in the page: the album's rows are all loaded. */
export function AlbumTracks({ album, scrollRef, entry }: { entry?: NavEntry; album: AlbumDetail; scrollRef: RefObject<HTMLElement | null> }) {
  const [sort, setSort] = useState<AlbumSort>("track");
  const hide = usePrefs().albumHide;
  const api = useRef<TrackListApi | null>(null);
  // 1.4 N18: opened at a song (search). A frame later the list knows where it starts on the page.
  useEffect(() => {
    const id = entry?.focusTrack;
    if (!id) return;
    const i = album.tracksList.findIndex((x) => x.id === id);
    const frame = requestAnimationFrame(() => {
      saveEntry(entry, { focusTrack: undefined });
      if (i >= 0) api.current?.show(i);
    });
    return () => cancelAnimationFrame(frame);
  }, [entry, album]);
  const sortMenu = useMenu();
  const colMenu = useMenu();
  const list = useMemo(() => (sort === "track" ? album.tracksList : [...album.tracksList].sort((a, b) => byKey[sort](a, b) || (a.trackNo ?? 0) - (b.trackNo ?? 0))), [album, sort]);
  const heads = useMemo(() => {
    const heads: { at: number; node: ReactNode }[] = [];
    if (album.discs > 1 && sort === "track")
    list.forEach((tr, i) => {
      const disc = tr.disc ?? 1;
      if (i > 0 && (list[i - 1].disc ?? 1) === disc) return;
      const same = list.filter((x) => (x.disc ?? 1) === disc);
      const sec = same.reduce((s, x) => s + x.durationSec, 0);
      heads.push({
        at: i,
        node: (
          <>
            <Icon name="disc" size="sm" />
            <span className="t-label">{t("album.disc", { n: disc })}</span>
            <span className="t-meta tl-muted">{t("album.disc.meta", { n: same.length, length: formatLength(sec) })}</span>
          </>
        ),
      });
    });
    return heads;
  }, [album, list, sort]);
  const isComp = (tr: AlbumTrack) => album.compilation || (album.artist !== undefined && tr.artist !== undefined && tr.artist !== album.artist);
  const total = list.reduce((s, x) => s + x.durationSec, 0);
  const cols: TLCol[] = [...(["rating", "last"] as const).filter((c) => !hide.includes(c)), ...(album.mixedFormats ? (["format"] as const) : []), "fav", "plays", "time"];
  const toggle = (c: "rating" | "last") => setPrefs({ albumHide: hide.includes(c) ? hide.filter((x) => x !== c) : [...hide, c] });
  const sortEntries: MenuEntry[] = ALBUM_SORTS.map((s) => ({ id: s.key, checked: s.key === sort, label: t(s.label), onSelect: () => setSort(s.key) }));
  const colEntries: MenuEntry[] = [
    { id: "rating", checked: !hide.includes("rating"), label: t("col.rating"), onSelect: () => toggle("rating") },
    { id: "last", checked: !hide.includes("last"), label: t("col.lastPlayed"), onSelect: () => toggle("last") },
  ];
  return (
    <DetailSection
      id="al-tracks-h"
      title={t("album.sec.tracks")}
      meta={
        <>
          {list.length} · <span dir="ltr">{formatLength(total)}</span>
        </>
      }
      controls={
        <>
          <ToolButton onOpen={(el) => sortMenu.openFromButton(el, "end")} expanded={!!sortMenu.state} label={t("artist.sortBy", { key: t(ALBUM_SORTS.find((x) => x.key === sort)!.label) })}>
            <span className="tm-tbtn-val">{t("artist.sortBy", { key: t(ALBUM_SORTS.find((x) => x.key === sort)!.label) })}</span>
          </ToolButton>
          {sortMenu.state ? <Menu entries={sortEntries} anchor={sortMenu.state.anchor} label={t("artist.sort")} onClose={sortMenu.close} returnFocus={sortMenu.state.opener} /> : null}
          <IconButton icon="columns" size="md" label={t("columns.tip")} aria-haspopup="menu" aria-expanded={!!colMenu.state} onClick={(e) => colMenu.openFromButton(e.currentTarget, "end")} />
          {colMenu.state ? <Menu entries={colEntries} anchor={colMenu.state.anchor} label={t("columns.button")} onClose={colMenu.close} returnFocus={colMenu.state.opener} /> : null}
        </>
      }
    >
      <SimpleTrackList
        id="al-tracks"
        label={t("album.tracklist.label")}
        pattern="tracklist"
        cols={cols}
        tracks={list}
        context={album.title}
        scrollRef={scrollRef}
        numberOf={(r, i) => (r as AlbumTrack).trackNo ?? i + 1}
        heads={heads}
        titleExtra={(r) => (isComp(r as AlbumTrack) && r.artist ? <span className="t-meta tm-sub tm-text tk-by" dir="auto">{r.artist}</span> : null)}
        menu={{ noAlbum: true }}
        apiRef={api}
        dragOut
      />
    </DetailSection>
  );
}
