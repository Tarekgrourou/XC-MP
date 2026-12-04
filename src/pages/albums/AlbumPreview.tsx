// XC-AlbumPreview: inline under the clicked card's row, one at a time. surface.raised · radius-lg.
// Esc collapses (focus returns to the card); Open album = Ctrl Enter. Two-column tracklist when ≥ 760 wide.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { t } from "../../i18n";
import { navigate } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { IconButton } from "../../ui/controls";
import { AlbumHeader } from "./AlbumHeader";
import { AlbumTracklist } from "./AlbumTracklist";

const TWO_COLUMNS_MIN = 760; // INTERACTION-PATTERNS: two-column preview at ≥ 760 (content width, not the window)

export function AlbumPreview({ id, onClose, previousRowHeight }: { id: number; onClose: () => void; previousRowHeight?: number }) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [wide, setWide] = useState(false);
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
      const wide = e.contentRect.width >= TWO_COLUMNS_MIN;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWide(wide));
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
          <AlbumHeader
            album={album}
            compact
            aside={
              <>
                <button type="button" className="al-open t-label" title={t("album.openHint")} onClick={() => navigate("album", { albumId: id })}>
                  {t("album.open")}
                  <Icon name="chev" size="sm" className="mirror" />
                </button>
                <IconButton icon="close" size="sm" label={t("album.collapse")} onClick={onClose} />
              </>
            }
          />
          <AlbumTracklist album={album} twoColumns={wide} />
        </>
      ) : (
        <div className="al-preview-skeleton" aria-busy />
      )}
    </section>
  );
}
