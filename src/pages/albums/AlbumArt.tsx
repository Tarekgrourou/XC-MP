// Album artwork from the user's files (xcart thumbnails). No art: missing cover B (v1.1 GRAPHICS.md) on
// surface.raised: the title letter at 96 px and up, the note glyph below; never a disc. While loading:
// surface.raised alone. Never generated art (CLAUDE.md). Tile size is read with a container query (albums.css).
// Kept light because the grid mounts many of these while scrolling: no subscription per card (the page passes
// the artwork version) and no reset effect (the parent keys it by id + version).
import { useEffect, useRef, useState } from "react";
import { albums, artUrl, useArtVersion } from "../../library/albums";
import { onScanEnded } from "../../library/status";
import { Icon } from "../../ui/Icon";
import "../../ui/album-art.css";

interface Props {
  id: number;
  px: 256 | 512 | 600;
  /** artwork version (library changes): pass from the page, or leave out to subscribe here */
  version: number;
  className?: string;
  /** album title, for the missing-cover letter (96 px and up); leave out where tiles are always small */
  title?: string | null;
}

const ARTICLE = /^(the|a|an)\s+/i;

/** Missing cover B: first letter of the title, uppercase, skipping a leading The / A / An (Arabic «ال» stays part
 *  of the word). Non-Latin titles use their first character. null when there is no usable character. */
export function coverLetter(title?: string | null): string | null {
  const t = title?.trim();
  if (!t) return null;
  const rest = t.replace(ARTICLE, "");
  const body = rest.length > 0 ? rest : t;
  for (const ch of body.normalize("NFC")) {
    if (/[\p{L}\p{N}]/u.test(ch)) return ch.toLocaleUpperCase();
  }
  return null;
}

/** Missing cover on surface.raised: letter (when the tile is 96 px or more and the title has one), else note glyph. */
function MissingCover({ title }: { title?: string | null }) {
  const letter = coverLetter(title);
  return (
    <span className="xc-art-ph" data-letter={letter ? "" : undefined}>
      {letter ? <span className="xc-art-letter">{letter}</span> : null}
      <Icon name="note" className="xc-art-note" />
    </span>
  );
}

function Art({ id, px, version, className, title }: Props) {
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const [attempt, setAttempt] = useState(0);
  const timer = useRef(0);
  // One retry: a 503 (scan running, or the request was dropped from the queue) looks like any other error.
  const onError = () => {
    if (attempt === 0) timer.current = window.setTimeout(() => setAttempt(1), 1500);
    else setState("none");
  };
  // refused because of a scan that changed nothing: once more when it is over
  useEffect(() => {
    if (state !== "none") return;
    return onScanEnded(() => {
      setAttempt((a) => a + 1);
      setState("loading");
    });
  }, [state]);
  const src = albums.available && state !== "none" ? `${artUrl(id, px, version)}${attempt ? `&r=${attempt}` : ""}` : null;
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
        <MissingCover title={title} />
      )}
    </span>
  );
}

/** Missing cover for a slot with no album (mosaics, a track without an album): note glyph. */
export function CoverPlaceholder({ title }: { title?: string | null }) {
  return (
    <span className="xc-art" data-state="none" aria-hidden>
      <MissingCover title={title} />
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
