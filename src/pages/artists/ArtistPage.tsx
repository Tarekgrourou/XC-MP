// Artist page (CR-09, G4 04–05): header on top (monogram, eyebrow, name, meta line, actions; bottom-aligned per
// D-03) → main column: Top tracks as song cards (by plays; hidden with no play history), Discography split into
// Albums · EPs & Singles · Appears on (release-type tag; no tag → Albums), All tracks virtualized in place with
// Sort → side column on the end: In your library, Your listening (below the main column when narrow).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { actions } from "../../library/actions";
import { artists, type ArtistDetail } from "../../library/artists";
import type { AlbumRow } from "../../library/albums";
import { library } from "../../library/client";
import { details, type ArtistExtra } from "../../library/details";
import { player, usePlaying } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import type { TrackRow } from "../../library/types";
import { list, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { formatTime } from "../../mock/library";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AlbumArtLive } from "../albums/AlbumArt";
import { AlbumGrid } from "../albums/AlbumGrid";
import { formatLength } from "../albums/AlbumTracklist";
import { DetailCard, Facts, ordinal, whenPlayed } from "../detail/DetailParts";
import { ArtistAvatar } from "./ArtistAvatar";
import { ArtistTracks } from "./ArtistTracks";
import "./artists.css";

const cssPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;

export function ArtistPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.artistId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [artist, setArtist] = useState<ArtistDetail | null | undefined>(undefined);
  const [extra, setExtra] = useState<ArtistExtra | null>(null);
  const restored = useRef(!entry.scrollTop);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => artists.detail(id)).then((a) => live && setArtist(a));
    void client.ready
      .then(() => details.artist(id))
      .then((e) => live && setExtra(e))
      .catch(() => live && setExtra(null));
    return () => {
      live = false;
    };
  }, [client, id, changed]);
  useLayoutEffect(() => {
    if (restored.current || !artist || !extra || !scrollRef.current) return;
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
  // side column beside the main one only while the main column keeps the workspace minimum
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < cssPx("--panel-w-min") + cssPx("--space-600") + cssPx("--workspace-w-min")));
    ro.observe(el);
    return () => ro.disconnect();
  }, [artist !== undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  if (artist === undefined) return <div className="page ar-detail" aria-busy />;
  if (artist === null)
    return (
      <div className="page ar-detail">
        <p className="t-body tl-muted">{t("artist.notFound")}</p>
      </div>
    );
  const sections: [string, MessageKey, AlbumRow[]][] = extra
    ? [
        ["albums", "artist.sec.albums", extra.albums],
        ["eps", "artist.sec.eps", extra.eps],
        ["appears", "artist.sec.appears", extra.appears],
      ]
    : [];
  const side = extra ? <ArtistSide extra={extra} /> : null;
  return (
    <div className="page ar-detail">
      <ArtistHeader artist={artist} extra={extra} />
      <div ref={bodyRef} className="ar-body" data-narrow={narrow || undefined}>
        <div className="ar-main">
          {extra?.top.length ? <TopTracks tracks={extra.top} name={artist.name} narrow={narrow} /> : null}
          {sections.some(([, , l]) => l.length) ? (
            <section aria-labelledby="ar-disc">
              <div className="dt-section-head">
                <h2 id="ar-disc" className="t-heading">
                  {t("artist.discography")}
                </h2>
                <span className="t-meta dt-section-note">{t("artist.newestFirst")}</span>
              </div>
              {sections.map(([key, label, albums]) =>
                albums.length ? (
                  <div key={key} className="ar-disc">
                    <h3 className="t-caption ar-year-head">{t(label, { n: albums.length })}</h3>
                    <AlbumGrid albums={albums} label={`${t("artist.discography.label", { name: artist.name })} · ${t(label, { n: albums.length })}`} />
                  </div>
                ) : null,
              )}
            </section>
          ) : null}
          {artist.tracks > 0 ? <ArtistTracks artistId={artist.id} name={artist.name} total={extra?.tracks ?? artist.tracks} scrollRef={scrollRef} changed={changed} /> : null}
        </div>
        {side ? <aside className="ar-side">{side}</aside> : null}
      </div>
    </div>
  );
}

/** Header: monogram · "Artist" eyebrow · name · meta line · actions (bottom-aligned, D-03). */
function ArtistHeader({ artist, extra }: { artist: ArtistDetail; extra: ArtistExtra | null }) {
  const menu = useMenu();
  const off = !player.available;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("artist", artist.id, artist.name, mode);
  const more: MenuEntry[] = [playlistMenuEntry(artist.tracks, () => actions.groupIds("artist", artist.id))];
  const years = extra?.yearFrom ? (extra.yearTo && extra.yearTo !== extra.yearFrom ? `${extra.yearFrom}–${extra.yearTo}` : String(extra.yearFrom)) : null;
  const meta = extra
    ? [
        extra.albums.length ? t("artists.row.albums", { n: extra.albums.length }) : null,
        extra.eps.length ? t("artist.meta.eps", { n: extra.eps.length }) : null,
        t("artists.row.tracks", { n: extra.tracks }),
        extra.durationSec ? formatLength(extra.durationSec) : null,
        years,
        extra.genres.length ? list(extra.genres) : null,
        extra.plays ? t("artist.meta.plays", { n: extra.plays }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : t("artists.row.tracks", { n: artist.tracks });
  return (
    <header className="ar-head">
      <ArtistAvatar name={artist.name} size="md" />
      <div className="ar-head-text">
        <span className="t-caption ar-eyebrow">{t("artist.eyebrow")}</span>
        <h1 className="t-display ar-title" dir="auto">
          {artist.name}
        </h1>
        <p className="t-meta ar-counts" dir="auto">
          {meta}
        </p>
        <div className="al-actions" role="toolbar" aria-label={t("artist.actions")}>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
            {t("album.play")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => play("shuffle")}>
            {t("album.shuffle")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => play("next")}>
            {t("album.playNext")}
          </Button>
          <Button variant="secondary" size="md" disabled={off} onClick={() => play("queue")}>
            {t("album.addToQueue")}
          </Button>
          <span className="al-actions-div" aria-hidden />
          <FavoriteButton kind="artist" id={artist.id} on={artist.favorite} name={artist.name} size="md" disabled={!actions.available} />
          <PinButton kind="artist" id={artist.id} />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </div>
      </div>
    </header>
  );
}

/** Top tracks as song cards: cover · title · album · time · plays; 3 across (2 when narrow). */
function TopTracks({ tracks, name, narrow }: { tracks: TrackRow[]; name: string; narrow: boolean }) {
  const playing = usePlaying();
  const ids = tracks.map((x) => x.id);
  return (
    <section aria-labelledby="ar-top">
      <div className="dt-section-head">
        <h2 id="ar-top" className="t-heading">
          {t("artist.top")}
        </h2>
        <span className="t-meta dt-section-note">{t("artist.byPlays")}</span>
      </div>
      <div className="ar-songs" data-narrow={narrow || undefined} role="list" aria-label={t("artist.top")}>
        {tracks.map((tr, i) => {
          const now = tr.id === playing.id && playing.state !== "stopped";
          const playable = player.available && !tr.missing && !tr.unsupported && !tr.offline;
          return (
            <div key={tr.id} role="listitem">
              <button type="button" className="ar-song" data-playing={now || undefined} disabled={!playable} title={t("row.play", { title: tr.title })} onClick={() => void player.playIds(ids, i, name)}>
                <span className="ar-song-art">{tr.albumId ? <AlbumArtLive id={tr.albumId} px={256} title={tr.album} /> : null}</span>
                <span className="ar-song-text">
                  <span className="t-body-strong ar-song-title" dir="auto">
                    {tr.title}
                  </span>
                  <span className="t-meta ar-song-sub" dir="auto">
                    {tr.album ?? ""}
                  </span>
                </span>
                <span className="ar-song-end">
                  <span className="t-tech ar-song-sub" dir="ltr">
                    {tr.durationSec > 0 ? formatTime(tr.durationSec) : ""}
                  </span>
                  {tr.plays ? <span className="t-meta ar-song-sub">{t("artist.song.plays", { n: tr.plays })}</span> : null}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ArtistSide({ extra }: { extra: ArtistExtra }) {
  const years = extra.yearFrom ? (extra.yearTo && extra.yearTo !== extra.yearFrom ? `${extra.yearFrom}–${extra.yearTo}` : String(extra.yearFrom)) : undefined;
  const formats = extra.formats.length ? (
    <span className="ar-formats">
      {extra.formats.map((f) => (
        <span key={f.format}>
          <span dir="ltr">{f.format}</span> · {t("artists.row.albums", { n: f.albums })}
        </span>
      ))}
    </span>
  ) : undefined;
  const most = extra.mostPlayed;
  return (
    <>
      <DetailCard title={t("artist.inLibrary")}>
        <Facts
          rows={[
            [t("artist.years"), years],
            [t("artist.genres"), extra.genres.length ? <span dir="auto">{list(extra.genres)}</span> : undefined],
            [t("detail.format"), formats],
            [t("artist.firstAdded"), extra.firstAdded ? formatDate(extra.firstAdded) : undefined],
            [t("detail.folder"), extra.folder ? <span dir="ltr">{extra.folder}</span> : undefined],
          ]}
        />
      </DetailCard>
      {extra.plays || extra.favorites ? (
        <DetailCard title={t("detail.listening")}>
          <Facts
            rows={[
              [t("detail.plays"), extra.plays ? (extra.rank ? t("artist.playsRank", { plays: extra.plays, rank: ordinal(extra.rank) }) : String(extra.plays)) : undefined],
              [t("detail.lastPlayed"), extra.lastPlayed ? whenPlayed(extra.lastPlayed) : undefined],
              [
                t("artist.mostPlayed"),
                most ? (
                  <button type="button" className="dt-link" dir="auto" onClick={() => navigate("album", { albumId: most.id })}>
                    {most.title}
                  </button>
                ) : undefined,
              ],
              [t("artist.favorites"), extra.favorites ? t("artists.row.tracks", { n: extra.favorites }) : undefined],
            ]}
          />
        </DetailCard>
      ) : null}
    </>
  );
}
