// Compact track list (INTERACTION-PATTERNS: preview, artist top tracks): lead (# / play) · title · album · time.
// Plays the list in its order; context menu as everywhere (README order).
import { rateFromKey } from "../library/rating";
import { rateMenuEntries } from "../library/rate-menu";
import { beginDrag } from "../ui/drag";
import { playlistMenuEntry } from "../library/playlist-menu";
import { FavoriteButton } from "../ui/Favorite";
import { isFav, setFavorites } from "../library/collections";
import { useState, type KeyboardEvent, type MouseEvent } from "react";
import type { TrackRow } from "../library/types";
import { actions } from "../library/actions";
import { removeMenuEntries } from "../library/remove";
import { player, usePlaying } from "../library/player";
import { navigate } from "../shell/nav";
import { t } from "../i18n";
import { formatTime } from "../mock/library";
import { Icon } from "../ui/Icon";
import { IconButton } from "../ui/controls";
import { Menu, type MenuAnchor, type MenuEntry } from "../ui/Menu";
import { PropertiesDialog } from "./PropertiesDialog";
import type { GenreRef } from "../library/browse";
import { genreEntries, trackGenres } from "./browse/genre-menu";
import "./albums/albums.css";
import { AlbumArtLive, CoverPlaceholder } from "./albums/AlbumArt";

export function trackMenu(tr: TrackRow, onProps: (id: number) => void, genres: GenreRef[] = []): MenuEntry[] {
  const live = player.available && !tr.missing && !tr.unsupported && !tr.offline;
  return [
    { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !live, onSelect: () => void player.add([tr.id], true) },
    { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !live, onSelect: () => void player.add([tr.id], false) },
    playlistMenuEntry(1, [tr.id], tr.offline),
    ...rateMenuEntries([tr], { disabled: tr.missing || tr.offline }),
    { kind: "separator", id: "s1" },
    { id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !tr.albumId, onSelect: () => tr.albumId && navigate("album", { albumId: tr.albumId }) },
    { id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !tr.artistId, onSelect: () => tr.artistId && navigate("artist", { artistId: tr.artistId }) },
    ...genreEntries(genres),
    { kind: "separator", id: "s2" },
    { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !actions.available || tr.missing, onSelect: () => void actions.reveal(tr.id) },
    { kind: "separator", id: "s3" },
    { id: "props", label: t("ctx.properties"), icon: "info", disabled: !actions.available, onSelect: () => onProps(tr.id) },
    ...removeMenuEntries([tr.id], tr.title),
  ];
}

/** `covers`: the lead cell shows the album cover instead of the number, and the second line the artist (Home › From your Favorites, B7). */
export function CompactTracks({ tracks, context, label, covers = false }: { tracks: TrackRow[]; context: string; label: string; covers?: boolean }) {
  const playing = usePlaying();
  const [sel, setSel] = useState(-1);
  const [ctx, setCtx] = useState<{ at: MenuAnchor; tr: TrackRow; opener: HTMLElement | null; genres: GenreRef[] } | null>(null);
  const [props, setProps] = useState<number | null>(null);
  const ids = tracks.map((x) => x.id);
  const playAt = (i: number) => {
    const tr = tracks[i];
    if (!player.available || !tr || tr.missing || tr.unsupported || tr.offline) return;
    void player.playIds(ids, i, context);
  };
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
    else if (e.key === "Enter" && at >= 0) playAt(Number(rows[at].dataset.tlRow));
    else if (at >= 0 && actions.available && rateFromKey(e, [tracks[Number(rows[at].dataset.tlRow)]].filter((x) => !x.missing && !x.offline))) {
      /* 1–5 / 0 */
    } else if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey && at >= 0 && actions.available) {
      const tr = tracks[Number(rows[at].dataset.tlRow)];
      void setFavorites("track", [tr.id], !isFav("track", tr.id, tr.favorite));
    }
    else if ((e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) && at >= 0) {
      const i = Number(rows[at].dataset.tlRow);
      void trackGenres(tracks[i].id).then((genres) => setCtx({ ...{ at: { rect: rows[at].getBoundingClientRect(), align: "end" }, tr: tracks[i], opener: rows[at] }, genres }));
    } else return;
    e.preventDefault();
  };
  return (
    <>
      <div className="tl tl-compact" role="grid" aria-label={label} onKeyDown={onKey}>
        <div className="tl-col" role="rowgroup">
          {tracks.map((tr, i) => {
            const now = tr.id === playing.id && playing.state !== "stopped" ? playing.state : undefined;
            const playable = !tr.missing && !tr.unsupported && !tr.offline;
            return (
              <div
                key={`${tr.id}-${i}`}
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
                  ) : covers ? (
                    <span className="tl-num tl-cover" aria-hidden>
                      {tr.albumId ? <AlbumArtLive id={tr.albumId} px={256} /> : <CoverPlaceholder />}
                    </span>
                  ) : (
                    <span className="t-tech tl-num">{i + 1}</span>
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
                    {covers ? (
                      tr.artist ? <span className="t-meta tl-muted tl-ellipsis" dir="auto">{tr.artist}</span> : null
                    ) : tr.album ? (
                      <span className="t-meta tl-muted tl-ellipsis" dir="auto">{tr.album}</span>
                    ) : null}
                  </span>
                </div>
                <div role="gridcell" className="tl-fav">
                  <FavoriteButton kind="track" id={tr.id} on={tr.favorite} name={tr.title} size="xs" tabIndex={-1} disabled={!actions.available || tr.offline} />
                </div>
                <div role="gridcell" className="t-tech tl-time" dir="ltr">{tr.durationSec > 0 ? formatTime(tr.durationSec) : ""}</div>
              </div>
            );
          })}
        </div>
      </div>
      {ctx ? <Menu entries={trackMenu(ctx.tr, setProps, ctx.genres)} anchor={ctx.at} label={t("ctx.label", { name: ctx.tr.title })} onClose={() => setCtx(null)} returnFocus={ctx.opener} /> : null}
      {props !== null ? <PropertiesDialog id={props} onClose={() => setProps(null)} /> : null}
    </>
  );
}
