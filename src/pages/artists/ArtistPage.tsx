// Artist page (R2): header band (monogram, eyebrow, name, meta line, actions; bottom-aligned per D-03), then full
// width: Top tracks as song cards (by plays; hidden with no play history), Discography split into Albums · EPs &
// Singles · Appears on (release-type tag; no tag → Albums), All tracks virtualized in place with Sort, About (In your
// library · Your listening).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { actions } from "../../library/actions";
import { artists, type ArtistDetail } from "../../library/artists";
import type { AlbumRow } from "../../library/albums";
import { library } from "../../library/client";
import { details, type ArtistExtra } from "../../library/details";
import { player } from "../../library/player";
import { playlistMenuEntry } from "../../library/playlist-menu";
import type { TrackRow } from "../../library/types";
import { list, t, type MessageKey } from "../../i18n";
import { formatDate } from "../../i18n/format";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AlbumGrid } from "../albums/AlbumGrid";
import { formatLength } from "../albums/AlbumTracklist";
import { AboutRow, DetailCard, DetailHeader, Facts, ordinal, whenPlayed } from "../detail/DetailParts";
import { ArtistAvatar } from "./ArtistAvatar";
import { ArtistTracks } from "./ArtistTracks";
import { SimpleTrackList } from "../../ui/tracklist/SimpleTrackList";
import "./artists.css";


export function ArtistPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.artistId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [artist, setArtist] = useState<ArtistDetail | null | undefined>(undefined);
  const [extra, setExtra] = useState<ArtistExtra | null>(null);
  const restored = useRef(!entry.scrollTop);
  const bodyRef = useRef<HTMLDivElement>(null);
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
  return (
    <div ref={bodyRef} className="page ar-detail dh-page">
      <ArtistHeader artist={artist} extra={extra} />
          {extra?.top.length ? <TopTracks tracks={extra.top} name={artist.name} scrollRef={scrollRef} /> : null}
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
          {extra ? <ArtistAbout extra={extra} /> : null}
    </div>
  );
}

/** Header band: monogram · "Artist" eyebrow · name · meta line · actions (bottom-aligned, D-03). */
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
    <DetailHeader
      art={<ArtistAvatar name={artist.name} size="md" />}
      round
      eyebrow={t("artist.eyebrow")}
      title={artist.name}
      meta={[<span dir="auto">{meta}</span>]}
      actionsLabel={t("artist.actions")}
      actions={
        <>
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
        </>
      }
      icons={
        <>
          <FavoriteButton kind="artist" id={artist.id} on={artist.favorite} name={artist.name} size="md" disabled={!actions.available} />
          <PinButton kind="artist" id={artist.id} />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    />
  );
}

/** Top tracks (R3 Double, top 5): cover · title over artist · rating · plays · time. */
function TopTracks({ tracks, name, scrollRef }: { tracks: TrackRow[]; name: string; scrollRef: RefObject<HTMLElement | null> }) {
  return (
    <section aria-labelledby="ar-top">
      <div className="dt-section-head">
        <h2 id="ar-top" className="t-heading">
          {t("artist.top")}
        </h2>
        <span className="t-meta dt-section-note">{t("artist.byPlays")}</span>
      </div>
      <SimpleTrackList id="ar-top" label={t("artist.top")} pattern="artwork" cols={["fav", "plays", "time"]} tracks={tracks.slice(0, 5)} context={name} scrollRef={scrollRef} menu={{ noArtist: true }} dragOut short />
    </section>
  );
}

/** About row: In your library · Your listening. */
function ArtistAbout({ extra }: { extra: ArtistExtra }) {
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
    <AboutRow id="ar-about">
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
    </AboutRow>
  );
}
