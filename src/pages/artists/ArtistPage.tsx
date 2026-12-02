// Artist detail (screen 07): artist header (128 monogram, "Artist" eyebrow, title-1, counts, actions; bottom-
// aligned per D-03) → discography (own albums, grouped by year; no release types: the library has none) →
// Top tracks (by plays) or, with no play history, the first 10 tracks in album order labelled "Tracks".
// Works with an empty discography (featured-only artists).
import { playlistMenuEntry } from "../../library/playlist-menu";
import { FavoriteButton } from "../../ui/Favorite";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { actions } from "../../library/actions";
import { artists, type ArtistDetail } from "../../library/artists";
import type { AlbumRow } from "../../library/albums";
import { library } from "../../library/client";
import { player } from "../../library/player";
import { t } from "../../i18n";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton } from "../../ui/controls";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { AlbumGrid } from "../albums/AlbumGrid";
import { CompactTracks } from "../CompactTracks";
import { ArtistAvatar } from "./ArtistAvatar";
import "./artists.css";

export function ArtistPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const id = entry.artistId ?? 0;
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const [artist, setArtist] = useState<ArtistDetail | null | undefined>(undefined);
  const restored = useRef(!entry.scrollTop);
  useEffect(() => {
    let live = true;
    void client.ready.then(() => artists.detail(id)).then((a) => live && setArtist(a));
    return () => {
      live = false;
    };
  }, [client, id, changed]);
  useLayoutEffect(() => {
    if (restored.current || !artist || !scrollRef.current) return;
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

  // group own albums by year, oldest first; albums without a year last
  const years = new Map<string, AlbumRow[]>();
  for (const a of artist.albums) {
    const k = a.year ? String(a.year) : "";
    years.set(k, [...(years.get(k) ?? []), a]);
  }
  return (
    <div className="page ar-detail">
      <ArtistHeader artist={artist} />
      {artist.albums.length ? (
        <section className="ar-section" aria-labelledby="ar-disc">
          <div className="section-head">
            <h2 id="ar-disc" className="t-heading">{t("artist.discography")}</h2>
            <span className="t-meta section-note">{t("artists.row.albums", { n: artist.albums.length })}</span>
          </div>
          {[...years.entries()].map(([year, list]) => (
            <div key={year || "none"} className="ar-year">
              <h3 className="t-caption ar-year-head">{year || t("artist.unknownYear")}</h3>
              <AlbumGrid albums={list} label={`${t("artist.discography.label", { name: artist.name })} · ${year || t("artist.unknownYear")}`} />
            </div>
          ))}
        </section>
      ) : null}
      {artist.list.length ? (
        <section className="ar-section" aria-labelledby="ar-top">
          <div className="section-head">
            <h2 id="ar-top" className="t-heading">{artist.listKind === "top" ? t("artist.top") : t("artist.tracks")}</h2>
            <Button variant="ghost" className="section-action" onClick={() => navigate("all-music", { filter: artist.name })}>
              {t("artist.seeAll")}
            </Button>
          </div>
          <CompactTracks tracks={artist.list} context={artist.name} label={artist.listKind === "top" ? t("artist.top") : t("artist.tracks")} />
        </section>
      ) : null}
    </div>
  );
}

/** XC-ArtistCard header: 128 monogram · eyebrow · title-1 · counts · action group (bottom-aligned, D-03). */
function ArtistHeader({ artist }: { artist: ArtistDetail }) {
  const menu = useMenu();
  const off = !player.available;
  const play = (mode: "play" | "shuffle" | "next" | "queue") => void actions.playGroup("artist", artist.id, artist.name, mode);
  const more: MenuEntry[] = [
    { id: "next", label: t("album.playNext"), icon: "pnext", disabled: off, onSelect: () => play("next") },
    { id: "queue", label: t("album.addToQueue"), icon: "addq", disabled: off, onSelect: () => play("queue") },
    playlistMenuEntry(artist.tracks, () => actions.groupIds("artist", artist.id)),
  ];
  const counts = t("artist.counts", { albums: t("artists.row.albums", { n: artist.albums.length }), tracks: t("artists.row.tracks", { n: artist.tracks }) });
  return (
    <header className="ar-head">
      <ArtistAvatar name={artist.name} size="lg" />
      <div className="ar-head-text">
        <span className="t-caption ar-eyebrow">{t("artist.eyebrow")}</span>
        <h1 className="t-title-1 ar-title" dir="auto">{artist.name}</h1>
        <p className="t-meta ar-counts">{counts}</p>
        <div className="al-actions" role="toolbar" aria-label={t("artist.actions")}>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
            {t("artist.playAll")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => play("shuffle")}>
            {t("album.shuffle")}
          </Button>
          <span className="al-actions-div" aria-hidden />
          <IconButton icon="pnext" size="md" label={t("album.playNext")} disabled={off} onClick={() => play("next")} />
          <IconButton icon="addq" size="md" label={t("album.addToQueue")} disabled={off} onClick={() => play("queue")} />
          <span className="al-actions-div" aria-hidden />
          <FavoriteButton kind="artist" id={artist.id} on={artist.favorite} name={artist.name} size="md" disabled={!actions.available} />
          <IconButton icon="pin" size="md" label={t("album.pin")} disabled title={t("later.update")} />
          <IconButton icon="more" size="md" label={t("album.more")} aria-haspopup="menu" onClick={(e) => menu.openFromButton(e.currentTarget)} />
          {menu.state ? <Menu entries={more} anchor={menu.state.anchor} label={t("album.more")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </div>
      </div>
    </header>
  );
}
