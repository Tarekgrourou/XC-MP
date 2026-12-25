// The track row menu (README order) for one row or a multi-selection, shared by every TrackList page.
// Many rows: a heading with the count, then the actions that take a set (Play next, Add to queue, Add to playlist,
// Rating, Remove from library / Delete files); "Go to …", Show in folder and Properties are one-row only.
import { actions } from "../../library/actions";
import type { GenreRef } from "../../library/browse";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { rateMenuEntries } from "../../library/rate-menu";
import { removeMenuEntries } from "../../library/remove";
import type { TrackState } from "../../library/track-state";
import type { TrackRow } from "../../library/types";
import { t } from "../../i18n";
import { navigate } from "../../shell/nav";
import { genreEntries } from "../../pages/browse/genre-menu";
import type { MenuEntry } from "../Menu";

export interface TrackMenuOpts {
  onProps: (id: number) => void;
  genres?: GenreRef[];
  /** hide "Go to album" (the album page) / "Go to artist" (the artist page) */
  noAlbum?: boolean;
  noArtist?: boolean;
  /** rating entries rate through this (Favorites: clearing shows Undo) */
  rate?: (rows: TrackState[], n: number) => void;
  /** after removal from the library (clears the selection) */
  done?: () => void;
  /** page entries before the remove group (playlist: Remove from playlist) */
  extra?: MenuEntry[];
}

/** `rows`: every track the menu acts on (`targetStates`); `head`: the row it was opened on. */
export function trackMenu(rows: TrackState[], head: TrackRow, o: TrackMenuOpts): MenuEntry[] {
  const one = rows.length === 1 ? head : null;
  const playable = rows.filter((r) => !r.missing && !r.unsupported && !r.offline);
  const live = player.available && playable.length > 0;
  const ids = rows.map((r) => r.id);
  const liveIds = playable.map((r) => r.id);
  const rate = rateMenuEntries(rows, { disabled: !!one && (one.missing || one.offline) });
  return [
    ...(one ? [] : [{ kind: "heading", id: "head", label: t("ctx.heading.many", { n: rows.length }) } as MenuEntry]),
    { id: "next", label: t("ctx.playNext"), icon: "pnext", disabled: !live, onSelect: () => void player.add(liveIds, true) },
    { id: "queue", label: t("ctx.addToQueue"), icon: "addq", disabled: !live, onSelect: () => void player.add(liveIds, false) },
    playlistMenuEntry(rows.length, ids, !!one?.offline),
    ...(o.rate ? rate.map((m) => ("kind" in m && m.kind === "rating" ? { ...m, onRate: (n: number) => o.rate!(rows, n) } : m)) : rate),
    { kind: "separator", id: "s1" },
    ...(o.noAlbum ? [] : [{ id: "album", label: t("ctx.goToAlbum"), icon: "disc", disabled: !one?.albumId, onSelect: () => one?.albumId && navigate("album", { albumId: one.albumId }) } as MenuEntry]),
    ...(o.noArtist ? [] : [{ id: "artist", label: t("ctx.goToArtist"), icon: "user", disabled: !one?.artistId, onSelect: () => one?.artistId && navigate("artist", { artistId: one.artistId }) } as MenuEntry]),
    ...genreEntries(one ? (o.genres ?? []) : []),
    { kind: "separator", id: "s2" },
    { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !one || !actions.available || one.missing, onSelect: () => one && void actions.reveal(one.id) },
    { kind: "separator", id: "s3" },
    { id: "props", label: t("ctx.properties"), icon: "info", disabled: !one || !actions.available, onSelect: () => one && o.onProps(one.id) },
    ...(o.extra ?? []),
    ...removeMenuEntries(ids, head, rows.length, o.done),
  ];
}
