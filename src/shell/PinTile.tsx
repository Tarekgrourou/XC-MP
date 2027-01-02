// 1.2 CR-19 · P2 Pinned grid tile. No title under the tile: name + kind in the tooltip and the accessible name.
// Album = cover, playlist = 2×2 mosaic of its first 4 albums, artist = round monogram (as 1.1), genre / decade =
// their 1.1 marks on a raised square. Hover dims the art and shows ▶ (BoxArt, R7 exception 3): a click on the tile
// opens it, only the ▶ circle plays. Playing: the marker on the picture (CR-60).
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import type { PinInfo } from "../library/collections";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { monogram } from "../pages/artists/ArtistAvatar";
import { decadeMark } from "../pages/group/group-name";
import { BoxArt } from "../ui/box";
import { Icon } from "../ui/Icon";
import { t } from "../i18n";

interface PinTileProps {
  pin: PinInfo;
  index: number;
  /** "Name · Kind": tooltip and accessible name */
  label: string;
  name: string;
  /** playlists: the first albums in playlist order (CR-06) */
  mosaic?: number[];
  playing: boolean;
  current: boolean;
  focusable: boolean;
  hot: boolean;
  onHot: (on: boolean) => void;
  onOpen: () => void;
  onPlay: () => void;
  onKey: (e: KeyboardEvent<HTMLDivElement>) => void;
  onFocusIn: () => void;
  onContext: (e: MouseEvent<HTMLDivElement>) => void;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
}

/** `small`: in the tile that shows the hidden pins (CR-59): smaller letters and glyph. */
export function PinFace({ pin, mosaic, small }: { pin: PinInfo; mosaic?: number[]; small?: boolean }) {
  switch (pin.kind) {
    case "album":
      return <AlbumArtLive id={pin.id} px={256} title={pin.name} />;
    case "playlist":
    case "smart": {
      const m = mosaic ?? [];
      if (m.length >= 4)
        return (
          <span className="pin-mosaic" aria-hidden>
            {m.slice(0, 4).map((a) => (
              <AlbumArtLive key={a} id={a} px={256} />
            ))}
          </span>
        );
      if (m.length) return <AlbumArtLive id={m[0]} px={256} />;
      return <CoverPlaceholder title={pin.name} />;
    }
    case "artist":
      return (
        <span className={`pin-mark ${small ? "t-badge" : "t-title-2"}`} aria-hidden>
          {monogram(pin.name)}
        </span>
      );
    case "decade":
      return (
        <span className={`pin-mark ${small ? "t-badge" : "t-label"}`} aria-hidden>
          {decadeMark(pin.id)}
        </span>
      );
    default:
      return (
        <span className="pin-mark" aria-hidden>
          <Icon name="tag" size={small ? "sm" : "xl"} />
        </span>
      );
  }
}

export function PinTile(p: PinTileProps) {
  return (
    <div
      className="pin-tile"
      role="button"
      data-pin={p.index}
      data-drop-index={p.index}
      data-drop={p.pin.kind === "playlist" ? `playlist:${p.pin.id}` : undefined}
      data-kind={p.pin.kind}
      data-box={p.pin.kind === "smart" ? "playlist" : p.pin.kind === "playlist" || p.pin.kind === "artist" || p.pin.kind === "album" ? p.pin.kind : "album"}
      tabIndex={p.focusable ? 0 : -1}
      aria-label={p.label}
      aria-current={p.current ? "page" : undefined}
      title={p.label.replace(" · ", "\n")}
      onKeyDown={p.onKey}
      onContextMenu={p.onContext}
      onPointerDown={p.onPointerDown}
      onPointerEnter={() => p.onHot(true)}
      onPointerLeave={() => p.onHot(false)}
      onFocus={() => {
        p.onFocusIn();
        p.onHot(true);
      }}
      onBlur={() => p.onHot(false)}
    >
      <BoxArt
        shape={p.pin.kind === "artist" ? "circle" : "tile"}
        className="pin-face"
        now={p.playing}
        active={p.hot}
        play={p.onPlay}
        onArt={p.onOpen}
        label={t("row.play", { title: p.name })}
      >
        <PinFace pin={p.pin} mosaic={p.mosaic} />
      </BoxArt>
    </div>
  );
}
