// XC-ActionGroup for albums. full: Play (primary, ink) · Shuffle | Play next · Add to queue | Favorite · Pin · More.
// compact (preview): Play + icon buttons.
import { PinButton } from "../../ui/PinButton";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { actions, type GroupMode } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { player } from "../../library/player";
import type { AlbumRow } from "../../library/albums";
import { t } from "../../i18n";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { useMenu, Menu, type MenuEntry } from "../../ui/Menu";

export function playAlbum(a: AlbumRow, mode: GroupMode) {
  if (!player.available) return;
  void actions.playGroup("album", a.id, a.title, mode);
}

export function AlbumActions({ album, compact = false }: { album: AlbumRow; compact?: boolean }) {
  const off = album.offline || !player.available;
  const menu = useMenu();
  const size = compact ? "sm" : "md";
  const more: MenuEntry[] = [
    { id: "next", label: t("album.playNext"), icon: "pnext", disabled: off, onSelect: () => playAlbum(album, "next") },
    { id: "queue", label: t("album.addToQueue"), icon: "addq", disabled: off, onSelect: () => playAlbum(album, "queue") },
    playlistMenuEntry(album.tracks, () => actions.groupIds("album", album.id), album.offline),
    ...removeAlbumMenuEntries(album),
  ];
  return (
    <div className="al-actions" role="toolbar" aria-label={t("album.actions")} data-compact={compact || undefined}>
      <Button variant="primary" icon="play" size={size} disabled={off} onClick={() => playAlbum(album, "play")}>
        {t("album.play")}
      </Button>
      {compact ? (
        <IconButton icon="shuffle" size={size} label={t("album.shuffle")} disabled={off} onClick={() => playAlbum(album, "shuffle")} />
      ) : (
        <Button variant="secondary" icon="shuffle" size={size} disabled={off} onClick={() => playAlbum(album, "shuffle")}>
          {t("album.shuffle")}
        </Button>
      )}
      {compact ? null : <span className="al-actions-div" aria-hidden />}
      <IconButton icon="pnext" size={size} label={t("album.playNext")} disabled={off} onClick={() => playAlbum(album, "next")} />
      <IconButton icon="addq" size={size} label={t("album.addToQueue")} disabled={off} onClick={() => playAlbum(album, "queue")} />
      {compact ? null : <span className="al-actions-div" aria-hidden />}
      <FavoriteButton kind="album" id={album.id} on={album.favorite} name={album.title} size={size} disabled={!actions.available} />
      {compact ? null : (
        <>
          <PinButton kind="album" id={album.id} size={size} />
          <IconButton icon="more" size={size} label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
        </>
      )}
      {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </div>
  );
}
