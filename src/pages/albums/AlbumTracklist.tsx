// XC-AlbumTracklist: album order (not sortable), track number first, disc headings when > 1 disc, footer.
// Artist only on compilations when it differs; format per row only when the album mixes formats.
// Two columns in the preview when it is ≥ 760 wide and has > 6 tracks.
// Album page (CR-09, G4 01–03): sticky header row, # · Title · Plays · Time, 1 px dividers, More on hover, and a
// footer with the release facts at the start and tracks · length at the end.
import { rateFromKey } from "../../library/rating";
import { rateMenuEntries } from "../../library/rate-menu";
import { beginDrag } from "../../ui/drag";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { FavoriteButton } from "../../ui/Favorite";
import { isFav, setFavorites } from "../../library/collections";
import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { AlbumDetail, AlbumTrack } from "../../library/albums";
import { actions } from "../../library/actions";
import { player, usePlaying } from "../../library/player";
import { t } from "../../i18n";
import { formatTime } from "../../mock/library";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/controls";
import { Menu, type MenuAnchor, type MenuEntry } from "../../ui/Menu";
import { PropertiesDialog } from "../PropertiesDialog";
import { navigate } from "../../shell/nav";
import { lengthParts } from "./AlbumArt";
import type { GenreRef } from "../../library/browse";
import { genreEntries, trackGenres } from "../browse/genre-menu";

export const formatLength = (sec: number) => {
  const { h, m } = lengthParts(sec);
  return h ? t("length.hmin", { h, m }) : t("length.min", { m });
};

type Block = { kind: "disc"; disc: number; count: number; sec: number } | { kind: "track"; i: number; tr: AlbumTrack };

export function AlbumTracklist({ album, twoColumns = false, page = false, footStart }: { album: AlbumDetail; twoColumns?: boolean; page?: boolean; footStart?: ReactNode }) {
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
  const split = twoColumns && list.length > 6 ? Math.ceil(blocks.length / 2) : blocks.length;
  const columns = split < blocks.length ? [blocks.slice(0, split), blocks.slice(split)] : [blocks];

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
          {now === "playing" ? (
            <span className="eq-bars" role="img" aria-label={t("row.playing")}>
              <span />
              <span />
              <span />
            </span>
          ) : now === "paused" ? (
            <Icon name="pause" size="xs" className="tm-paused" label={t("row.paused")} />
          ) : (
            <span className="t-tech tl-num">{tr.trackNo ?? i + 1}</span>
          )}
          {playable && now !== "playing" ? (
            <IconButton
              icon="play"
              label={t("row.play", { title: tr.title })}
              size="xs"
              look="solid-round"
              tabIndex={-1}
              className="tl-play"
              onClick={(e) => {
                e.stopPropagation();
                playAt(i);
              }}
            />
          ) : null}
        </div>
        <div role="gridcell" className="tl-title">
          {tr.missing ? <Icon name="warn" size="sm" className="tm-warn" label={t("missing.fileNotFound")} /> : null}
          <span className="tl-text">
            <span className="t-body tl-ellipsis" dir="auto">{tr.title}</span>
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
        {page ? <div role="gridcell" className="t-tech tl-plays">{tr.plays ? tr.plays : ""}</div> : null}
        <div role="gridcell" className="t-tech tl-time" dir="ltr">{tr.durationSec > 0 ? formatTime(tr.durationSec) : ""}</div>
        {page ? (
          <div role="gridcell" className="tl-more">
            <IconButton
              icon="more"
              size="xs"
              label={t("album.more")}
              aria-haspopup="menu"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                setSel(i);
                const opener = e.currentTarget;
                void trackGenres(tr.id).then((genres) => setCtx({ at: { rect: opener.getBoundingClientRect(), align: "end" }, tr, opener, genres }));
              }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  const total = list.reduce((s, x) => s + x.durationSec, 0);
  return (
    <>
      <div className="tl" role="grid" aria-label={t("album.tracklist.label")} aria-rowcount={blocks.length + (page ? 1 : 0)} data-two={columns.length > 1 || undefined} data-mixed={album.mixedFormats || undefined} data-page={page || undefined} onKeyDown={onKey}>
        {page ? (
          <div role="row" className="tl-row tl-head t-caption">
            <span role="columnheader">{t("col.index")}</span>
            <span role="columnheader">{t("col.title")}</span>
            {album.mixedFormats ? <span role="columnheader">{t("col.format")}</span> : null}
            <span role="columnheader" aria-label={t("col.favorite")} />
            <span role="columnheader" className="tl-plays">{t("detail.col.plays")}</span>
            <span role="columnheader" className="tl-time">{t("col.duration")}</span>
            <span role="columnheader" aria-label={t("col.more")} />
          </div>
        ) : null}
        {columns.map((c, k) => (
          <div key={k} className="tl-col" role="rowgroup">
            {c.map(row)}
          </div>
        ))}
      </div>
      {page ? (
        <div className="t-meta tl-foot" data-page>
          <span dir="auto">{footStart}</span>
          <span>
            {t("album.tracks", { n: list.length })} · <span dir="ltr">{formatTime(total)}</span>
          </span>
        </div>
      ) : (
        <p className="t-meta tl-foot">
          {t("album.tracks", { n: list.length })} · {formatLength(total)}
        </p>
      )}
      {ctx ? <Menu entries={entries(ctx.tr, ctx.genres)} anchor={ctx.at} label={t("ctx.label", { name: ctx.tr.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </>
  );
}
