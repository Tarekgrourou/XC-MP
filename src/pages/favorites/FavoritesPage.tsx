// Screen 08 Favorites (INTERACTION-PATTERNS § Favorites): collection header (mosaic 160, bottom-aligned as decided
// 2026-12-02) → underline tabs Overview · Tracks · Albums · Artists → overview shelves or the tab's list.
// The Tracks / Albums / Artists tabs are the library pages, scoped to favorites. An empty tab shows its own state.
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { favorites, useFavVersion, type FavOverview } from "../../library/collections";
import { library } from "../../library/client";
import { actions } from "../../library/actions";
import { player } from "../../library/player";
import { t, type MessageKey } from "../../i18n";
import { navigate, saveEntry, type NavEntry } from "../../shell/nav";
import { Button, IconButton, Tabs } from "../../ui/controls";
import { AllMusic } from "../AllMusic";
import { AlbumsPage } from "../albums/AlbumsPage";
import { ArtistsPage } from "../artists/ArtistsPage";
import { AlbumArtLive, CoverPlaceholder } from "../albums/AlbumArt";
import { AlbumGrid } from "../albums/AlbumGrid";
import { ArtistAvatar } from "../artists/ArtistAvatar";
import { CompactTracks } from "../CompactTracks";
import { Section } from "../home/HomePage";
import "../home/home.css";
import "./favorites.css";

type Tab = "overview" | "tracks" | "albums" | "artists";
const TABS: Tab[] = ["overview", "tracks", "albums", "artists"];

export function FavoritesPage({ entry, scrollRef }: { entry: NavEntry; scrollRef: RefObject<HTMLElement | null> }) {
  const client = library();
  const changed = useSyncExternalStore(client.subscribeChanged, client.getChanged);
  const favVersion = useFavVersion();
  const [tab, setTab] = useState<Tab>(TABS.includes(entry.tab as Tab) ? (entry.tab as Tab) : "overview");
  const [ov, setOv] = useState<FavOverview | null>(null);

  useEffect(() => {
    let live = true;
    void client.ready.then(() => favorites.overview()).then((o) => live && setOv(o));
    return () => {
      live = false;
    };
  }, [client, changed, favVersion]);

  const choose = (next: Tab) => {
    if (next === tab) return;
    // each tab starts at the top with its own filter and focus
    saveEntry(entry, { tab: next, scrollTop: 0, filter: undefined, focus: undefined, albumGrid: undefined });
    scrollRef.current?.scrollTo({ top: 0 });
    setTab(next);
  };

  const counts: Record<Tab, number> = { overview: 0, tracks: ov?.tracks ?? 0, albums: ov?.albums ?? 0, artists: ov?.artists ?? 0 };
  const nothing = ov !== null && !ov.tracks && !ov.albums && !ov.artists;
  return (
    <div className="page fv-page">
      <Header ov={ov} />
      <div className="fv-tabs">
        <Tabs<Tab>
          look="underline"
          idPrefix="fv"
          label={t("fv.tabs")}
          value={tab}
          onChange={choose}
          tabs={TABS.map((k) => ({ value: k, label: t(`fv.tab.${k}` as MessageKey), count: k === "overview" ? undefined : counts[k] }))}
        />
      </div>
      <div id="fv-panel" role="tabpanel" aria-labelledby={`fv-tab-${tab}`} className="fv-panel">
        {ov === null ? null : tab === "overview" ? (
          nothing ? <Empty kind="all" /> : <Overview ov={ov} onTab={choose} />
        ) : counts[tab] === 0 ? (
          <Empty kind={tab} />
        ) : tab === "tracks" ? (
          <AllMusic key="fv-tracks" entry={entry} scrollRef={scrollRef} scope="favorites" />
        ) : tab === "albums" ? (
          <AlbumsPage key="fv-albums" entry={entry} scrollRef={scrollRef} scope="favorites" />
        ) : (
          <ArtistsPage key="fv-artists" entry={entry} scrollRef={scrollRef} scope="favorites" />
        )}
      </div>
    </div>
  );
}

/** Collection header: mosaic 160 (2 × 2) · caption eyebrow · title-1 · one meta line · actions under the meta. */
function Header({ ov }: { ov: FavOverview | null }) {
  const off = !ov?.tracks || !player.available;
  const play = (mode: "play" | "shuffle" | "queue") => void actions.playGroup("favorites", 0, t("fv.title"), mode);
  const meta = ov
    ? [
        t("allMusic.meta.tracks", { n: ov.tracks }),
        t("albums.meta", { n: ov.albums }),
        t("artists.meta", { n: ov.artists }),
        ...(ov.tracks ? [t("fv.minutes", { n: Math.round(ov.durationSec / 60) })] : []),
      ].join(" · ")
    : "";
  const cells = [0, 1, 2, 3].map((i) => ov?.mosaic[i]);
  return (
    <header className="fv-head">
      <div className="fv-mosaic" aria-hidden>
        {cells.map((id, i) => (id ? <AlbumArtLive key={`${i}-${id}`} id={id} px={256} /> : <CoverPlaceholder key={`p${i}`} />))}
      </div>
      <div className="fv-head-text">
        <span className="t-caption fv-eyebrow">{t("fv.eyebrow")}</span>
        <h1 className="t-title-1 fv-title">{t("fv.title")}</h1>
        <p className="t-meta fv-meta">{meta}</p>
        <div className="al-actions" role="toolbar" aria-label={t("fv.actions")}>
          <Button variant="primary" icon="play" size="md" disabled={off} onClick={() => play("play")}>
            {t("fv.playAll")}
          </Button>
          <Button variant="secondary" icon="shuffle" size="md" disabled={off} onClick={() => play("shuffle")}>
            {t("album.shuffle")}
          </Button>
          <span className="al-actions-div" aria-hidden />
          <IconButton icon="addq" size="md" label={t("album.addToQueue")} disabled={off} onClick={() => play("queue")} />
        </div>
      </div>
    </header>
  );
}

function Overview({ ov, onTab }: { ov: FavOverview; onTab: (t: Tab) => void }) {
  const see = (label: MessageKey, tab: Tab) => (
    <Button variant="ghost" className="section-action" onClick={() => onTab(tab)}>
      {t(label)}
    </Button>
  );
  return (
    <div className="fv-overview">
      <div className="ho-group">
        <Section id="fv-recent" title={t("fv.recent")} note={t("fv.recent.note")}>
          <ul className="ho-list">
            {ov.recent.map((r) => (
              <li key={`${r.kind}-${r.id}`}>
                <RecentLine r={r} />
              </li>
            ))}
          </ul>
        </Section>
        {ov.mostPlayed.length ? (
          <Section id="fv-most" title={t("fv.most")} note={t("fv.most.note")} action={see("fv.allTracks", "tracks")}>
            <CompactTracks tracks={ov.mostPlayed} context={t("fv.title")} label={t("fv.most")} />
          </Section>
        ) : null}
      </div>
      <Section id="fv-albums" title={t("fv.albums")} note={t("albums.meta", { n: ov.albums })} action={ov.albums ? see("fv.allAlbums", "albums") : undefined}>
        {ov.recentAlbums.length ? <AlbumGrid albums={ov.recentAlbums} label={t("fv.albums")} /> : <p className="t-meta ho-muted">{t("fv.albums.none")}</p>}
      </Section>
      <Section id="fv-artists" title={t("fv.artists")} note={t("artists.meta", { n: ov.artists })} action={ov.artists ? see("fv.allArtists", "artists") : undefined}>
        {ov.recentArtists.length ? (
          <ul className="fv-artists">
            {ov.recentArtists.map((a) => (
              <li key={a.id}>
                <button type="button" className="ho-line" onClick={() => navigate("artist", { artistId: a.id })}>
                  <ArtistAvatar name={a.name} size="sm" />
                  <span className="ho-line-text">
                    <span className="t-body-strong ho-ellipsis" dir="auto">{a.name}</span>
                    <span className="t-meta ho-muted ho-ellipsis">
                      {t("artist.counts", { albums: t("artists.row.albums", { n: a.albums }), tracks: t("artists.row.tracks", { n: a.tracks }) })}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t-meta ho-muted">{t("fv.artists.none")}</p>
        )}
      </Section>
    </div>
  );
}

/** "Recently favorited": a track plays, an album or artist opens. */
function RecentLine({ r }: { r: FavOverview["recent"][number] }) {
  if (r.kind === "artist") {
    return (
      <button type="button" className="ho-line" onClick={() => navigate("artist", { artistId: r.id })}>
        <ArtistAvatar name={r.name} size="sm" />
        <span className="ho-line-text">
          <span className="t-body-strong ho-ellipsis" dir="auto">{r.name}</span>
          <span className="t-meta ho-muted ho-ellipsis">{t("fv.recent.artist", { n: r.albums })}</span>
        </span>
      </button>
    );
  }
  const isTrack = r.kind === "track";
  const albumId = isTrack ? r.albumId : r.id;
  const sub = isTrack ? (r.artist ? t("fv.recent.track", { artist: r.artist }) : t("fv.recent.trackOnly")) : r.artist ? t("fv.recent.album", { artist: r.artist }) : t("fv.recent.albumOnly");
  const playable = !isTrack || (!r.missing && !r.unsupported && !r.offline);
  return (
    <button
      type="button"
      className="ho-line"
      disabled={isTrack && (!playable || !player.available)}
      aria-label={isTrack ? t("row.play", { title: r.title }) : undefined}
      onClick={() => (isTrack ? void player.playIds([r.id], 0, t("fv.title")) : navigate("album", { albumId: r.id }))}
    >
      <span className="ho-row-art">{albumId ? <AlbumArtLive id={albumId} px={256} /> : <CoverPlaceholder />}</span>
      <span className="ho-line-text">
        <span className="t-body-strong ho-ellipsis" dir="auto">{r.title}</span>
        <span className="t-meta ho-muted ho-ellipsis" dir="auto">{sub}</span>
      </span>
    </button>
  );
}

const EMPTY: Record<"all" | "tracks" | "albums" | "artists", { title: MessageKey; body: MessageKey; action: MessageKey; go: () => void }> = {
  all: { title: "fv.empty.title", body: "fv.empty.body", action: "fv.empty.tracks.action", go: () => navigate("all-music") },
  tracks: { title: "fv.empty.tracks.title", body: "fv.empty.tracks.body", action: "fv.empty.tracks.action", go: () => navigate("all-music") },
  albums: { title: "fv.empty.albums.title", body: "fv.empty.albums.body", action: "fv.empty.albums.action", go: () => navigate("albums") },
  artists: { title: "fv.empty.artists.title", body: "fv.empty.artists.body", action: "fv.empty.artists.action", go: () => navigate("artists") },
};

/** Scoped empty state: heading, one sentence, one action (README § States). */
function Empty({ kind }: { kind: keyof typeof EMPTY }) {
  const e = EMPTY[kind];
  return (
    <div className="fv-empty">
      <p className="t-heading">{t(e.title)}</p>
      <p className="t-body ho-muted">{t(e.body)}</p>
      <Button variant="secondary" onClick={e.go}>
        {t(e.action)}
      </Button>
    </div>
  );
}
