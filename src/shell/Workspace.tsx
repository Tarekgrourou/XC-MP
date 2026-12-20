// Workspace: routes the current history entry to its page. Genres and History are still shell mocks.
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { useRef } from "react";
import { BrowsePage } from "../pages/browse/BrowsePage";
import { AlbumsPage } from "../pages/albums/AlbumsPage";
import { AlbumPage } from "../pages/albums/AlbumPage";
import { HomePage } from "../pages/home/HomePage";
import { ArtistPage } from "../pages/artists/ArtistPage";
import { FavoritesPage } from "../pages/favorites/FavoritesPage";
import { PlaylistPage } from "../pages/playlists/PlaylistPage";
import { SmartPlaylistPage } from "../pages/playlists/SmartPlaylistPage";
import { PlaylistsPage } from "../pages/playlists/PlaylistsPage";
import { GroupPage } from "../pages/group/GroupPage";
import { MostPlayedPage } from "../pages/lists/MostPlayedPage";
import { RecentlyAddedPage } from "../pages/lists/RecentlyAddedPage";
import { RemovedPage } from "../pages/lists/RemovedPage";
import { firstRunOf, useLibraryStatus } from "../library/status";
import { FirstRun, NoMusicFound, OfflineBanner } from "./LibraryStates";
import { showSourcesTab } from "./Sidebar";
import { PAGE_TITLES, useNav } from "./nav";


export function Workspace() {
  const { current, index } = useNav();
  const title = PAGE_TITLES[current.page];
  const scrollRef = useRef<HTMLElement>(null);
  const status = useLibraryStatus();
  // S-01 / S-03 replace the workspace content (title bar, sidebar and playback bar stay).
  if (firstRunOf(status)) {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <FirstRun />
      </main>
    );
  }
  const playable = status.sources.reduce((n, s) => n + s.tracks, status.loose);
  if (status.loaded && !status.scanning && playable === 0) {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <NoMusicFound onOpenSources={showSourcesTab} />
      </main>
    );
  }
  if (current.page === "albums") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <AlbumsPage key={`albums-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "home") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <OfflineBanner />
        <HomePage key={`home-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "favorites") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <OfflineBanner />
        <FavoritesPage key={`favorites-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "playlist") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <PlaylistPage key={`playlist-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "smart") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <SmartPlaylistPage key={`smart-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "playlists") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <PlaylistsPage key={`playlists-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "artist") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <ArtistPage key={`artist-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "genre" || current.page === "decade") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <GroupPage key={`${current.page}-${index}`} kind={current.page} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "removed") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <RemovedPage key={`rb-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "most-played" || current.page === "recently-added") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        {current.page === "most-played" ? <MostPlayedPage key={`mp-${index}`} entry={current} scrollRef={scrollRef} /> : <RecentlyAddedPage key={`ra-${index}`} entry={current} scrollRef={scrollRef} />}
      </main>
    );
  }
  if (current.page === "album") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <AlbumPage key={`album-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  if (current.page === "browse") {
    return (
      <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
        <BrowsePage key={`browse-${index}`} entry={current} scrollRef={scrollRef} />
      </main>
    );
  }
  return (
    <main key={`ws-${index}`} ref={scrollRef} className="workspace" aria-label={t("shell.workspace")}>
      <div className="page" key={current.page}>
        <OfflineBanner />
        <header className="page-header">
          <h1 className="t-title-1">{title}</h1>
        </header>
        <div className="mock-placeholder">
          <Icon name="layout" size="xl" />
          <p className="t-heading">{title}</p>
          <p className="t-body mock-placeholder-note">{t("shell.mockPage")}</p>
        </div>
      </div>
    </main>
  );
}
