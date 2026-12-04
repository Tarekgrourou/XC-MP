// Album artwork from the user's files (xcart thumbnails). No art: the disc placeholder on surface.raised;
// while loading: surface.raised alone. Never generated art (CLAUDE.md).
// Kept light because the grid mounts many of these while scrolling: no subscription per card (the page passes
// the artwork version) and no reset effect (the parent keys it by id + version).
import { useRef, useState } from "react";
import { albums, artUrl, useArtVersion } from "../../library/albums";
import { Icon } from "../../ui/Icon";

interface Props {
  id: number;
  px: 256 | 600;
  /** artwork version (library changes): pass from the page, or leave out to subscribe here */
  version: number;
  className?: string;
}

function Art({ id, px, version, className }: Props) {
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const [attempt, setAttempt] = useState(0);
  const timer = useRef(0);
  // One retry: a 503 (scan running, or the request was dropped from the queue) looks like any other error.
  const onError = () => {
    if (attempt === 0) timer.current = window.setTimeout(() => setAttempt(1), 1500);
    else setState("none");
  };
  const src = albums.available && state !== "none" ? `${artUrl(id, px, version)}${attempt ? "&r=1" : ""}` : null;
  return (
    <span className={`xc-art ${className ?? ""}`} data-state={src ? state : "none"} aria-hidden>
      {src ? (
        <img
          key={src}
          // an image already in the memory cache can finish before React attaches onLoad
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0) setState((s) => (s === "ok" ? s : "ok"));
          }}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState("ok")}
          onError={onError}
        />
      ) : (
        <Icon name="disc" size="lg" className="xc-art-ph" />
      )}
    </span>
  );
}

/** The disc placeholder on surface.raised, for a slot with no album (mosaics). */
export function DiscPlaceholder() {
  return (
    <span className="xc-art" data-state="none" aria-hidden>
      <Icon name="disc" size="lg" className="xc-art-ph" />
    </span>
  );
}

/** Grid cards: version from the page. */
export function AlbumArt(props: Props) {
  return <Art key={`${props.id}:${props.px}:${props.version}`} {...props} />;
}

/** Headers and previews: subscribes to the artwork version itself. */
export function AlbumArtLive(props: Omit<Props, "version">) {
  const version = useArtVersion();
  return <AlbumArt {...props} version={version} />;
}

/** "42 min" · "1 h 12 min" */
export function lengthParts(sec: number) {
  const m = Math.round(sec / 60);
  return m >= 60 ? { h: Math.floor(m / 60), m: m % 60 } : { h: 0, m };
}
