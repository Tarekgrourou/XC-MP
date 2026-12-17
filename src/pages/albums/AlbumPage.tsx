// Album page (1.3 D1, CR-23/24): band (art 160, type label, title, artist byline, year · tracks · length · genre ·
// badge, actions) → Tracks (P2, Sort + Columns) → Other versions → About tiles → More by → Files (1.3-A).
// Compact bar once the band scrolls out. Only what the library has: empty facts and tiles are left out.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { library } from "../../library/client";
import { details, type AlbumExtra } from "../../library/details";
import { actions } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { usePlaylistsVersion } from "../../library/collections";
import { t } from "../../i18n";
import { formatSize } from "../../i18n/format";
import { goBack, navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AboutTiles, CompactBar, DetailHeader, DetailSection } from "../detail/DetailParts";
import { relative } from "../../i18n/relative";
import { AlbumArtLive } from "./AlbumArt";
import { playAlbum } from "./AlbumActions";
import { AlbumGrid } from "./AlbumGrid";
import { AlbumFiles, AlbumVersions } from "./AlbumFiles";
import { AlbumTracks, formatLength } from "./AlbumTracklist";
import "./albums.css";

export function AlbumPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.albumId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const playlistsVersion = usePlaylistsVersion();
  const [album, setAlbum] = useState<AlbumDetail | null | undefined>(undefined);
  const [extra, setExtra] = useState<AlbumExtra | null>(null);
  const restored = useRef(!entry.scrollTop);
  const bandRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => albums.detail(id)).then((a) => live && setAlbum(a));
    return () => {
      live = false;
    };
  }, [client, id, changed]);
  useEffect(() => {
    let live = true;
    void client.ready
      .then(() => details.album(id))
      .then((e) => live && setExtra(e))
      .catch(() => live && setExtra(null));
    return () => {
      live = false;
    };
  }, [client, id, changed, playlistsVersion]);
  // history: back to the same scroll position
  useLayoutEffect(() => {
    if (restored.current || !album || !scrollRef.current) return;
    restored.current = true;
    scrollRef.current.scrollTop = entry.scrollTop ?? 0;
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => restored.current && saveEntry(entry, { scrollTop: el.scrollTop });
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [entry, scrollRef]);

  if (album === undefined) return <div className="page al-page" aria-busy />;
  if (album === null)
    return (
      <div className="page al-page">
        <p className="t-body al-gone">{t("album.notFound")}</p>
      </div>
    );
  const more = extra?.more ?? [];
  const off = album.offline || !player.available;
  return (
    <div className="page al-page dh-page">
      <CompactBar band={bandRef} scrollRef={scrollRef} art={<AlbumArtLive id={album.id} px={256} title={album.title} />} title={album.title} playLabel={t("album.play")} disabled={off} onPlay={() => playAlbum(album, "play")} />
      <AlbumHeader album={album} extra={extra} bandRef={bandRef} />
      <AlbumTracks album={album} scrollRef={scrollRef} />
      {extra ? <AlbumVersions versions={extra.versions} /> : null}
      {extra ? <AlbumAbout album={album} extra={extra} /> : null}
      {more.length && album.artist ? (
        <DetailSection
          id="al-more"
          title={t("album.moreBy", { artist: album.artist })}
          controls={
            album.artistId ? (
              <button type="button" className="t-meta dt-section-link" onClick={() => navigate("artist", { artistId: album.artistId })}>
                {t("detail.openArtist")}
                <Icon name="chev" size="xs" className="mirror" />
              </button>
            ) : null
          }
        >
          <AlbumGrid albums={more.slice(0, 6)} label={t("album.moreBy", { artist: album.artist })} oneRow more={album.artistId ? { unit: (n) => t("browse.more.albums", { n }), onOpen: () => navigate("artist", { artistId: album.artistId }) } : undefined} />
        </DetailSection>
      ) : null}
      <AlbumFiles album={album} scrollRef={scrollRef} />
    </div>
  );
}

function releaseEyebrow(type?: string) {
  const words = (type ?? "").toLowerCase().split(/[^a-z0-9]+/);
  if (words.includes("ep")) return t("album.eyebrow.ep");
  if (words.includes("single")) return t("album.eyebrow.single");
  return t("album.page");
}

function AlbumHeader({ album, extra, bandRef }: { album: AlbumDetail; extra: AlbumExtra | null; bandRef: RefObject<HTMLElement | null> }) {
  const menu = useMenu();
  const off = album.offline || !player.available;
  const firstTrack = album.tracksList.find((x) => !x.missing);
  const reveal = () => firstTrack && void actions.reveal(firstTrack.id);
  const moreEntries: MenuEntry[] = [
    playlistMenuEntry(album.tracks, () => actions.groupIds("album", album.id), album.offline),
    { kind: "separator", id: "s1" },
    { id: "folder", label: t("ctx.showInFolder"), icon: "explorer", disabled: !actions.available || !firstTrack, onSelect: reveal },
    ...removeAlbumMenuEntries(album, goBack), // its page has nothing left to show
  ];
  return (
    <DetailHeader
      art={<AlbumArtLive id={album.id} px={600} className="dh-cover" title={album.title} />}
      eyebrow={releaseEyebrow(extra?.releaseType)}
      title={album.title}
      bandRef={bandRef}
      byline={
        album.artist ? (
          <button type="button" className="al-artist t-body-strong" dir="auto" disabled={!album.artistId} onClick={() => album.artistId && navigate("artist", { artistId: album.artistId })}>
            {album.artist}
          </button>
        ) : null
      }
      meta={[
        album.year ? <span>{album.year}</span> : null,
        <span>{[t("album.tracks", { n: album.tracks }), formatLength(album.durationSec)].join(" · ")}</span>,
        album.genre && album.genreId ? (
          <button type="button" className="dt-meta-link" dir="auto" onClick={() => navigate("genre", { genre: album.genreId, narrowName: album.genre })}>
            {album.genre}
          </button>
        ) : null,
        album.format ? (
          <span className="tm-badge t-badge dh-badge" dir="ltr">
            {album.format}
          </span>
        ) : null,
      ]}
      below={
        album.offline || album.missing ? (
          <p className="t-meta al-notice">
            <Icon name={album.offline ? "drive" : "warn"} size="sm" />
            {album.offline ? t("album.offline") : t("album.missingTracks", { n: album.missing })}
          </p>
        ) : null
      }
      actionsLabel={t("album.actions")}
      actions={
        <>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => playAlbum(album, "play")}>
            {t("album.play")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => playAlbum(album, "shuffle")}>
            {t("album.shuffle")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => playAlbum(album, "next")}>
            {t("album.playNext")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => playAlbum(album, "queue")}>
            {t("album.addToQueue")}
          </Button>
        </>
      }
      icons={
        <>
          <FavoriteButton kind="album" id={album.id} on={album.favorite} name={album.title} size="md" disabled={!actions.available} />
          <PinButton kind="album" id={album.id} size="md" />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={moreEntries} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    />
  );
}

/** About tiles (CR-24): Released · Label · Size · format · Plays · last played. */
function AlbumAbout({ album, extra }: { album: AlbumDetail; extra: AlbumExtra }) {
  const size = [extra.size ? formatSize(extra.size) : null, album.format?.split(" ")[0]].filter(Boolean).join(" · ");
  return (
    <AboutTiles
      id="al-about"
      tiles={[
        [t("detail.released"), album.year ? String(album.year) : undefined],
        [t("detail.label"), extra.label ? <span dir="auto">{extra.label}</span> : undefined],
        [t("detail.size"), size ? <span dir="ltr">{size}</span> : undefined],
        [t("detail.plays"), extra.plays ? (extra.lastPlayed ? t("detail.playsLast", { plays: extra.plays, when: relative(extra.lastPlayed, Date.now()) }) : String(extra.plays)) : undefined],
      ]}
    />
  );
}
