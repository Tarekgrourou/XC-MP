// XC-AlbumHeader: artwork · genre eyebrow · title · artist link · facts · notice · action group.
// full: 200 art, display title (2 lines max); compact: 112 art, title-2 (preview). Top-aligned; actions at the
// bottom of the art column's height. Only facts the library has (no label, no invented description).
import type { ReactNode } from "react";
import type { AlbumDetail } from "../../library/albums";
import { t } from "../../i18n";
import { navigate } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { AlbumArtLive } from "./AlbumArt";
import { AlbumActions } from "./AlbumActions";
import { formatLength } from "./AlbumTracklist";

export function AlbumHeader({ album, compact = false, aside }: { album: AlbumDetail; compact?: boolean; aside?: ReactNode }) {
  const Title = compact ? "h2" : "h1";
  const facts = [album.year ? String(album.year) : null, t("album.tracks", { n: album.tracks }), formatLength(album.durationSec)].filter(Boolean).join(" · ");
  return (
    <header className="al-head" data-compact={compact || undefined}>
      <AlbumArtLive id={album.id} px={compact ? 256 : 600} className="al-head-art" title={album.title} />
      <div className="al-head-text">
        {album.genre && !compact ? <span className="t-caption al-eyebrow" dir="auto">{album.genre}</span> : null}
        <Title className={compact ? "t-title-2 al-title al-title-1line" : "t-display al-title"} dir="auto" title={album.title}>
          {album.title}
        </Title>
        {album.artist ? (
          <button
            type="button"
            className={`al-artist ${compact ? "t-body-strong" : "t-heading"}`}
            dir="auto"
            disabled={!album.artistId}
            onClick={() => album.artistId && navigate("artist", { artistId: album.artistId })}
          >
            {album.artist}
          </button>
        ) : null}
        <p className="t-meta al-facts">
          <span>{facts}</span>
          {album.format ? <span className="tm-badge t-badge" dir="ltr">{album.format}</span> : null}
        </p>
        {album.offline || album.missing ? (
          <p className="t-meta al-notice">
            <Icon name={album.offline ? "drive" : "warn"} size="sm" />
            {album.offline ? t("album.offline") : t("album.missingTracks", { n: album.missing })}
          </p>
        ) : null}
        <div className="al-head-actions">
          <AlbumActions album={album} compact={compact} />
        </div>
      </div>
      {aside ? <div className="al-head-aside">{aside}</div> : null}
    </header>
  );
}
