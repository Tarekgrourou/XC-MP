// Workspace with mock page content. Real pages arrive in Stage 2 (All Music) and Stage 5 (the rest).
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import { LIBRARY_COUNTS, RECENT_FAVORITES, formatTime } from "../mock/library";
import { useRef } from "react";
import { AllMusic } from "../pages/AllMusic";
import { AlbumsPage } from "../pages/albums/AlbumsPage";
import { AlbumPage } from "../pages/albums/AlbumPage";
import { ArtistsPage } from "../pages/artists/ArtistsPage";
import { ArtistPage } from "../pages/artists/ArtistPage";
import { useLibraryStatus } from "../library/status";
import { FirstRun, NoMusicFound, OfflineBanner } from "./LibraryStates";
import { showSourcesTab } from "./Sidebar";
import { PAGE_TITLES, navigate, useNav } from "./nav";
import { library } from "../library/client";
import { actions } from "../library/actions";
import { t } from "../i18n";

/** Shuffle the whole library (available tracks, library order as the base). */
async function shuffleLibrary() {
  const client = library();
  await client.ready;
  const v = await client.query({ sort: { key: "library", dir: 1 }, filter: "", hideUnavailable: true });
  if (v && v.count) await actions.shuffleView(v.viewId, t("home.libraryContext"));
}

function HomeMock() {
  return (
    <section className="ws-section" aria-labelledby="ws-fav">
      <div className="section-head">
        <h2 id="ws-fav" className="t-heading">From your Favorites</h2>
        <span className="t-meta section-note">{RECENT_FAVORITES.length} tracks</span>
        <Button variant="ghost" className="section-action">See all</Button>
      </div>
      <ul className="mock-list">
        {RECENT_FAVORITES.map((t) => (
          <li key={t.id} className="mock-row">
            <div className="mock-row-text">
              <span className="t-body-strong meta" dir="auto">{t.title}</span>
              <span className="t-meta mock-row-sub meta" dir="auto">{t.artist}</span>
            </div>
            <span className="t-tech mock-row-time" dir="ltr">{formatTime(t.durationSec)}</span>
            <IconButton icon="play" label={`Play ${t.title}`} size="xs" />
            <IconButton icon="heartf" label={`Remove ${t.title} from Favorites`} size="xs" className="fav-on" />
          </li>
        ))}
      </ul>
      <div className="section-actions">
        <Button variant="secondary" icon="play">Play favorites</Button>
        <Button variant="secondary" icon="shuffle">Shuffle</Button>
      </div>
    </section>
  );
}

export function Workspace() {
  const { current, index } = useNav();
  const title = PAGE_TITLES[current.page];
  const scrollRef = useRef<HTMLElement>(null);
  const status = useLibraryStatus();
  // S-01 / S-03 replace the workspace content (title bar, sidebar and playback bar stay).
  if (status.loaded && status.sources.length === 0) {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <FirstRun />
      </main>
    );
  }
  const playable = status.sources.reduce((n, s) => n + s.tracks, 0);
  if (status.loaded && !status.scanning && playable === 0) {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <NoMusicFound onOpenSources={showSourcesTab} />
      </main>
    );
  }
  if (current.page === "albums") {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <AlbumsPage key={`albums-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "artists") {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <ArtistsPage key={`artists-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "artist") {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <ArtistPage key={`artist-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "album") {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <AlbumPage key={`album-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "all-music") {
    return (
      <main ref={scrollRef} className="workspace" aria-label="Workspace">
        <AllMusic key={`all-music-${index}`} entry={current} scrollRef={scrollRef} banner={<OfflineBanner />} />
      </main>
    );
  }
  return (
    <main ref={scrollRef} className="workspace" aria-label="Workspace">
      <div className="page" key={current.page}>
        <OfflineBanner />
        <header className="page-header">
          <h1 className="t-title-1">{title}</h1>
          {current.page === "home" ? (
            <span className="t-meta page-meta">
              {LIBRARY_COUNTS.albums} albums · {LIBRARY_COUNTS.artists} artists · {LIBRARY_COUNTS.tracks} tracks
            </span>
          ) : null}
          <div className="page-actions">
            <Button variant="secondary" icon="shuffle" size="md" disabled={!actions.available} onClick={() => void shuffleLibrary()}>
              {t("home.shuffleLibrary")}
            </Button>
            <Button variant="secondary" icon="note" size="md" onClick={() => navigate("all-music")}>All Music</Button>
          </div>
        </header>
        {current.page === "home" ? (
          <HomeMock />
        ) : (
          <div className="mock-placeholder">
            <Icon name="layout" size="xl" />
            <p className="t-heading">{title}</p>
            <p className="t-body mock-placeholder-note">Shell mock. This page is built in a later stage.</p>
          </div>
        )}
      </div>
    </main>
  );
}
