// XC-AlbumPreview (E14 peek): inline under the clicked card's row, one at a time. surface.raised · radius-lg.
// One header line: cover · title over "artist · year · tracks · length · format" · Play · Open album › · ×.
// The P2 tracklist flows into 2 columns at ≥ 760 and 3 at ≥ 1,100 (content width, not the window).
// Esc collapses (focus returns to the card); Open album = Ctrl Enter.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { t } from "../../i18n";
import { navigate } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { Button, IconButton } from "../../ui/controls";
import { player } from "../../library/player";
import { AlbumArtLive } from "./AlbumArt";
import { playAlbum } from "./AlbumActions";
import { AlbumTracklist, formatLength } from "./AlbumTracklist";

const TWO_COLUMNS_MIN = 760; // INTERACTION-PATTERNS: two-column preview at ≥ 760 (content width, not the window)
const THREE_COLUMNS_MIN = 1100; // E14 peek: three columns at full width

export function AlbumPreview({ id, onClose, previousRowHeight }: { id: number; onClose: () => void; previousRowHeight?: number }) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [cols, setCols] = useState<1 | 2 | 3>(1);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    void albums.detail(id).then((a) => live && setAlbum(a));
    return () => {
      live = false;
    };
  }, [id]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      const n = w >= THREE_COLUMNS_MIN ? 3 : w >= TWO_COLUMNS_MIN ? 2 : 1;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCols(n));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);
  // focus moves to the first track row once the album is loaded
  useEffect(() => {
    if (album) ref.current?.querySelector<HTMLElement>("[data-tl-row]")?.focus({ preventScroll: true });
  }, [album]);

  return (
    <section
      ref={ref}
      className="al-preview"
      style={!album && previousRowHeight ? { minBlockSize: `calc(${previousRowHeight}px - var(--space-400) * 2)` } : undefined}
      role="region"
      aria-label={t("album.preview.label", { title: album?.title ?? "" })}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.stopPropagation();
          navigate("album", { albumId: id });
        }
      }}
    >
      {album ? (
        <>
          <header className="al-peek-head">
            <AlbumArtLive id={album.id} px={256} className="al-peek-art" title={album.title} />
            <div className="al-peek-text">
              <h2 className="t-heading al-peek-title" dir="auto" title={album.title}>
                {album.title}
              </h2>
              <p className="t-meta al-peek-facts">
                {album.artist ? (
                  <>
                    <bdi>{album.artist}</bdi>
                    {" · "}
                  </>
                ) : null}
                {[album.year ? String(album.year) : null, t("album.tracks", { n: album.tracks }), formatLength(album.durationSec)].filter(Boolean).join(" · ")}
                {album.format ? (
                  <>
                    {" · "}
                    <span dir="ltr">{album.format}</span>
                  </>
                ) : null}
              </p>
            </div>
            <div className="al-peek-actions">
              <Button variant="primary" icon="play" size="sm" disabled={album.offline || !player.available} onClick={() => playAlbum(album, "play")}>
                {t("album.play")}
              </Button>
              <button type="button" className="al-open t-label" title={t("album.openHint")} onClick={() => navigate("album", { albumId: id })}>
                {t("album.open")}
                <Icon name="chev" size="sm" className="mirror" />
              </button>
              <IconButton icon="close" size="sm" label={t("album.collapse")} onClick={onClose} />
            </div>
          </header>
          <AlbumTracklist album={album} columns={cols} />
        </>
      ) : (
        <div className="al-preview-skeleton" aria-busy />
      )}
    </section>
  );
}
