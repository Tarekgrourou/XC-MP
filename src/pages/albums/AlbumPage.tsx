// Album page (R2): header band (art, eyebrow, title, artist · year · genre · length · badge, actions) → tracklist
// with Plays and the footer from tags → comment → More by artist → About (Details · Your listening · In your
// playlists). Only what the library has: empty facts and empty cards are left out.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { library } from "../../library/client";
import { details, type AlbumExtra } from "../../library/details";
import { actions } from "../../library/actions";
import { removeAlbumMenuEntries } from "../../library/remove";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import { usePlaylistsVersion } from "../../library/collections";
import { t } from "../../i18n";
import { formatBits, formatDate, formatKhz, formatSize } from "../../i18n/format";
import { goBack, navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Icon } from "../../ui/Icon";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AboutRow, DetailCard, DetailHeader, Facts, RatingValue, playsWithRank, whenPlayed } from "../detail/DetailParts";
import { AlbumArtLive } from "./AlbumArt";
import { playAlbum } from "./AlbumActions";
import { AlbumGrid } from "./AlbumGrid";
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
  const footStart = [album.year ? t("album.released", { year: String(album.year) }) : null, extra?.label].filter(Boolean).join(" · ");
  const more = extra?.more ?? [];
  return (
    <div className="page al-page dh-page">
      <AlbumHeader album={album} extra={extra} />
      <div>
        <AlbumTracks album={album} footStart={footStart} scrollRef={scrollRef} />
        {extra?.comment ? (
          <p className="t-meta dt-comment" dir="auto">
            {extra.comment}
          </p>
        ) : null}
      </div>
      {more.length && album.artist ? (
        <section aria-labelledby="al-more">
          <div className="dt-section-head">
            <h2 id="al-more" className="t-heading" dir="auto">
              {t("album.moreBy", { artist: album.artist })}
            </h2>
            {album.artistId ? (
              <button type="button" className="t-meta dt-section-link" onClick={() => navigate("artist", { artistId: album.artistId })}>
                {t("detail.openArtist")}
                <Icon name="chev" size="xs" className="mirror" />
              </button>
            ) : null}
          </div>
          <AlbumGrid albums={more} label={t("album.moreBy", { artist: album.artist })} oneRow more={album.artistId ? { unit: (n) => t("browse.more.albums", { n }), onOpen: () => navigate("artist", { artistId: album.artistId }) } : undefined} />
        </section>
      ) : null}
      {extra ? <AlbumAbout album={album} extra={extra} /> : null}
    </div>
  );
}

function releaseEyebrow(type?: string) {
  const words = (type ?? "").toLowerCase().split(/[^a-z0-9]+/);
  if (words.includes("ep")) return t("album.eyebrow.ep");
  if (words.includes("single")) return t("album.eyebrow.single");
  return t("album.page");
}

function AlbumHeader({ album, extra }: { album: AlbumDetail; extra: AlbumExtra | null }) {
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
  const yearLabel = [album.year ? String(album.year) : null, extra?.label].filter(Boolean).join(" · ");
  return (
    <DetailHeader
      art={<AlbumArtLive id={album.id} px={600} className="dh-cover" title={album.title} />}
      eyebrow={releaseEyebrow(extra?.releaseType)}
      title={album.title}
      meta={[
        album.artist ? (
          <button
            type="button"
            className="al-artist t-meta"
            dir="auto"
            disabled={!album.artistId}
            onClick={() => album.artistId && navigate("artist", { artistId: album.artistId })}
          >
            {album.artist}
          </button>
        ) : null,
        yearLabel ? <span dir="auto">{yearLabel}</span> : null,
        album.genre && album.genreId ? (
          <button type="button" className="dt-meta-link" dir="auto" onClick={() => navigate("genre", { genre: album.genreId, narrowName: album.genre })}>
            {album.genre}
          </button>
        ) : null,
        <span>{[t("album.tracks", { n: album.tracks }), formatLength(album.durationSec)].join(" · ")}</span>,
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

/** About row: Details · Your listening · In your playlists (each only when it has something). */
function AlbumAbout({ album, extra }: { album: AlbumDetail; extra: AlbumExtra }) {
  const firstTrack = album.tracksList.find((x) => !x.missing);
  const reveal = () => firstTrack && void actions.reveal(firstTrack.id);
  const listening: [string, ReactNode][] = [
        [t("detail.plays"), extra.plays ? playsWithRank(extra.plays, extra.rank) : undefined],
        [t("detail.lastPlayed"), extra.lastPlayed ? whenPlayed(extra.lastPlayed) : undefined],
        [
          t("detail.progress"),
          extra.playedTracks
            ? extra.playedTracks >= album.tracks
              ? t("detail.progress.all", { total: album.tracks })
              : t("detail.progress.some", { played: extra.playedTracks, total: album.tracks })
            : undefined,
        ],
        [t("detail.rating"), extra.rated && extra.ratingAvg ? <RatingValue avg={extra.ratingAvg} n={extra.rated} /> : undefined],
      ];
  return (
    <AboutRow id="al-about">
      <DetailCard title={t("detail.details")}>
          <Facts
            rows={[
              [t("detail.format"), album.format ? <span dir="ltr">{album.format}</span> : undefined],
              [t("detail.bitDepth"), extra.bitDepth ? <span dir="ltr">{formatBits(extra.bitDepth)}</span> : undefined],
              [t("detail.sampleRate"), extra.sampleRate ? <span dir="ltr">{formatKhz(extra.sampleRate)}</span> : undefined],
              [t("detail.size"), extra.size ? <span dir="ltr">{formatSize(extra.size)}</span> : undefined],
              [t("detail.folder"), album.folder ? <span dir="ltr">{album.folder}</span> : undefined],
              [t("detail.added"), extra.added ? formatDate(extra.added) : undefined],
            ]}
          />
          {firstTrack && actions.available ? (
            <Button variant="secondary" size="sm" icon="folder-open" onClick={reveal}>
              {t("detail.openFolder")}
            </Button>
          ) : null}
        </DetailCard>
      {listening.some(([, v]) => v) ? (
        <DetailCard title={t("detail.listening")}>
          <Facts rows={listening} />
        </DetailCard>
      ) : null}
      {extra.playlists.length ? (
        <DetailCard title={t("detail.inPlaylists")}>
          <div className="dt-chips">
            {extra.playlists.map((p) => (
              <button key={p.id} type="button" className="t-meta dt-chip" dir="auto" onClick={() => navigate("playlist", { playlistId: p.id })}>
                {p.name}
              </button>
            ))}
          </div>
        </DetailCard>
      ) : null}
    </AboutRow>
  );
}
