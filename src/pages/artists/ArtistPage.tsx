// Artist page (1.3 D1, CR-23/25): band (initials circle, type label, name, albums · EPs · tracks · plays, actions),
// then stacked sections: Top tracks (P3, 5, "Show 10"; hidden with no play history) → Albums (albums + EPs and
// singles in one grid, own sort; Appears on below) → All songs (P2 under album group rows, own filter and sort) →
// About tiles (Active years · Genres · Total time · Plays). Compact bar once the band scrolls out.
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
import { drawerKey } from "../../shell/drawer";
import { saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { FavoriteButton } from "../../ui/Favorite";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { PinButton } from "../../ui/PinButton";
import { AlbumGrid } from "../albums/AlbumGrid";
import { formatLength } from "../albums/AlbumTracklist";
import { AboutTiles, CompactBar, DetailHeader, DetailSection } from "../detail/DetailParts";
import { ToolButton } from "../TableControls";
import { Icon } from "../../ui/Icon";
import { relative } from "../../i18n/relative";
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
  const bandRef = useRef<HTMLElement>(null);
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
  const off = !player.available;
  return (
    <div ref={bodyRef} className="page ar-detail dh-page">
      <CompactBar band={bandRef} scrollRef={scrollRef} art={<span data-round><ArtistAvatar name={artist.name} size="sm" /></span>} title={artist.name} play={{ label: t("album.play") }} disabled={off} onPlay={() => void actions.playGroup("artist", artist.id, artist.name, "play")} />
      <ArtistHeader artist={artist} extra={extra} bandRef={bandRef} />
      {extra?.top.length ? <TopTracks tracks={extra.top} name={artist.name} scrollRef={scrollRef} /> : null}
      {extra && extra.albums.length + extra.eps.length + extra.appears.length ? <Discography extra={extra} name={artist.name} entry={entry} /> : null}
      {artist.tracks > 0 ? <ArtistTracks artistId={artist.id} name={artist.name} total={extra?.tracks ?? artist.tracks} durationSec={extra?.durationSec} scrollRef={scrollRef} changed={changed} /> : null}
      {extra ? <ArtistAbout extra={extra} /> : null}
    </div>
  );
}

type DiscSort = "new" | "old" | "title";
const DISC_SORTS: { key: DiscSort; label: MessageKey }[] = [
  { key: "new", label: "artist.disc.newest" },
  { key: "old", label: "artist.disc.oldest" },
  { key: "title", label: "artist.sort.title" },
];
const discOrder: Record<DiscSort, (a: AlbumRow, b: AlbumRow) => number> = {
  new: (a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title),
  old: (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title),
  title: (a, b) => a.title.localeCompare(b.title),
};

/** Albums (CR-25): albums and EPs and singles in one grid with its own sort; Appears on as a second row. */
function Discography({ extra, name, entry }: { extra: ArtistExtra; name: string; entry: NavEntry }) {
  const [sort, setSort] = useState<DiscSort>("new");
  const menu = useMenu();
  const own = [...extra.albums, ...extra.eps].sort(discOrder[sort]);
  const appears = [...extra.appears].sort(discOrder[sort]);
  const label = t(DISC_SORTS.find((x) => x.key === sort)!.label);
  const meta = [extra.albums.length ? t("artists.row.albums", { n: extra.albums.length }) : null, extra.eps.length ? t("artist.meta.eps", { n: extra.eps.length }) : null].filter(Boolean).join(" · ");
  return (
    <DetailSection
      id="ar-disc"
      title={t("artist.sec.albumsTitle")}
      meta={meta || null}
      controls={
        <>
          <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} label={t("artist.sortBy", { key: label })}>
            <span className="tm-tbtn-val">{label}</span>
          </ToolButton>
          {menu.state ? <Menu entries={DISC_SORTS.map((x) => ({ id: x.key, checked: x.key === sort, label: t(x.label), onSelect: () => setSort(x.key) }))} anchor={menu.state.anchor} label={t("artist.sort")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      }
    >
      {own.length ? <AlbumGrid albums={own} drawer={drawerKey(entry, "albums")} label={t("artist.discography.label", { name })} /> : null}
      {appears.length ? (
        <div className="ar-disc">
          <h3 className="t-caption ar-year-head">{t("artist.sec.appears", { n: appears.length })}</h3>
          <AlbumGrid albums={appears} drawer={drawerKey(entry, "appears")} label={`${t("artist.discography.label", { name })} · ${t("artist.sec.appears", { n: appears.length })}`} />
        </div>
      ) : null}
    </DetailSection>
  );
}

/** Header band: monogram · "Artist" eyebrow · name · meta line · actions (bottom-aligned, D-03). */
function ArtistHeader({ artist, extra, bandRef }: { artist: ArtistDetail; extra: ArtistExtra | null; bandRef: RefObject<HTMLElement | null> }) {
  const menu = useMenu();
  const off = !player.available;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("artist", artist.id, artist.name, mode);
  const more: MenuEntry[] = [playlistMenuEntry(artist.tracks, () => actions.groupIds("artist", artist.id))];
  const meta = extra
    ? [
        extra.albums.length ? t("artists.row.albums", { n: extra.albums.length }) : null,
        extra.eps.length ? t("artist.meta.eps", { n: extra.eps.length }) : null,
        t("artists.row.tracks", { n: extra.tracks }),
        extra.plays ? t("artist.meta.plays", { n: extra.plays }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : t("artists.row.tracks", { n: artist.tracks });
  return (
    <DetailHeader
      art={<ArtistAvatar name={artist.name} size="md" />}
      round
      bandRef={bandRef}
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

/** Top tracks (CR-25, P3): 5 by plays, "Show 10" opens up to 10. */
function TopTracks({ tracks, name, scrollRef }: { tracks: TrackRow[]; name: string; scrollRef: RefObject<HTMLElement | null> }) {
  const [all, setAll] = useState(false);
  const n = all ? 10 : 5;
  return (
    <DetailSection
      id="ar-top-h"
      title={t("artist.top")}
      meta={t("artist.byPlays")}
      controls={
        tracks.length > 5 ? (
          <button type="button" className="t-meta dt-section-link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t("artist.top.less") : t("artist.top.more", { n: Math.min(10, tracks.length) })}
            <Icon name="chev" size="xs" className="mirror" />
          </button>
        ) : null
      }
    >
      <SimpleTrackList id="ar-top" label={t("artist.top")} pattern="artwork" cols={["last", "fav", "plays", "time"]} tracks={tracks.slice(0, n)} context={name} scrollRef={scrollRef} menu={{ noArtist: true }} dragOut short />
    </DetailSection>
  );
}

/** About tiles (CR-25): Active years · Genres · Total time · Plays. */
function ArtistAbout({ extra }: { extra: ArtistExtra }) {
  const years = extra.yearFrom ? (extra.yearTo && extra.yearTo !== extra.yearFrom ? `${extra.yearFrom}–${extra.yearTo}` : String(extra.yearFrom)) : undefined;
  return (
    <AboutTiles
      id="ar-about"
      tiles={[
        [t("artist.activeYears"), years ? <span dir="ltr">{years}</span> : undefined],
        [t("artist.genres"), extra.genres.length ? <span dir="auto">{list(extra.genres)}</span> : undefined],
        [t("artist.totalTime"), extra.durationSec ? formatLength(extra.durationSec) : undefined],
        [t("detail.plays"), extra.plays ? (extra.lastPlayed ? t("detail.playsLast", { plays: extra.plays, when: relative(extra.lastPlayed, Date.now()) }) : String(extra.plays)) : undefined],
      ]}
    />
  );
}
