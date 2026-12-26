// XC-AlbumPreview (E14 peek): inline under the clicked card's row, one at a time. surface.raised · radius-lg.
// One header line: cover · title over "artist · year · tracks · length · format" · Play · Open album › · ×.
// The P2 tracklist flows into 2 columns at ≥ 600 and 3 at ≥ 960 (content width, not the window): E14 "3 at full width,
// 2 when narrow" (a 1100 window gives the peek ~730, a 1440 one ~1,050).
// Esc collapses (focus returns to the card); Open album = Ctrl Enter.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { albums, type AlbumDetail } from "../../library/albums";
import { t } from "../../i18n";
import { drawerOf, sizeDrawer } from "../../shell/drawer";
import { navigate } from "../../shell/nav";
import { Icon } from "../../ui/Icon";
import { Button, IconButton } from "../../ui/controls";
import { player } from "../../library/player";
import { AlbumArtLive } from "./AlbumArt";
import { playAlbum } from "./AlbumActions";
import { AlbumTracklist, formatLength } from "./AlbumTracklist";

const TWO_COLUMNS_MIN = 600; // E14 peek: two columns when narrow (was 760 in INTERACTION-PATTERNS)
const THREE_COLUMNS_MIN = 960; // E14 peek: three columns at full width

/** onResize: the peek changed height (album loaded, columns switched, window resized); a virtual grid must re-place the
    rows below it, or they keep their old offsets and draw over it. `drawer`: where the page remembers it (T2): its
    last height holds the place until the album has loaded. `takeFocus`: false for a drawer that was open already. */
export function AlbumPreview({ id, onClose, onResize, drawer, takeFocus = true }: { id: number; onClose: () => void; onResize?: () => void; drawer?: string; takeFocus?: boolean }) {
  const [album, setAlbum] = useState<AlbumDetail | null>(null);
  const [cols, setCols] = useState<1 | 2 | 3>(1);
  const ref = useRef<HTMLElement>(null);
  const [heldHeight] = useState(() => {
    const d = drawer === undefined ? undefined : drawerOf(drawer);
    return d?.id === id ? d.height : undefined;
  });
  const loaded = useRef(false);
  loaded.current = album !== null;
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;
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
      frame = requestAnimationFrame(() => {
        setCols(n);
        onResizeRef.current?.();
        if (drawer !== undefined && loaded.current) sizeDrawer(drawer, id, el.offsetHeight);
      });
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [drawer, id]);
  // focus moves to the first track row once the album is loaded
  useEffect(() => {
    if (album && takeFocus) ref.current?.querySelector<HTMLElement>("[data-tl-row]")?.focus({ preventScroll: true });
  }, [album]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section
      ref={ref}
      className="al-preview"
      style={!album && heldHeight ? { minBlockSize: heldHeight } : undefined}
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
              <h2 className="t-title-2 al-peek-title" dir="auto" title={album.title}>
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
