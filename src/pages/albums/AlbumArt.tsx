// Album artwork from the user's files (xcart thumbnails). No art, or not yet: the disc placeholder on
// surface.raised. Never generated art (CLAUDE.md).
import { useEffect, useRef, useState } from "react";
import { albums, artUrl, useArtVersion } from "../../library/albums";
import { Icon } from "../../ui/Icon";

interface Props {
  id: number;
  px: 256 | 600;
  className?: string;
}

export function AlbumArt({ id, px, className }: Props) {
  const version = useArtVersion();
  const [state, setState] = useState<"loading" | "ok" | "none">("loading");
  const [attempt, setAttempt] = useState(0);
  const timer = useRef(0);
  useEffect(() => {
    setState("loading");
    setAttempt(0);
    return () => window.clearTimeout(timer.current);
  }, [id, px, version]);
  // One retry: a 503 (scan running, or the request was dropped from the queue) looks like any other error.
  const onError = () => {
    if (attempt === 0) timer.current = window.setTimeout(() => setAttempt(1), 1500);
    else setState("none");
  };
  const src = albums.available && state !== "none" ? `${artUrl(id, px, version)}${attempt ? "&r=1" : ""}` : null;
  return (
    <span className={`xc-art ${className ?? ""}`} data-state={state} aria-hidden>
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
      ) : null}
      {state !== "ok" ? <Icon name="disc" size="lg" className="xc-art-ph" /> : null}
    </span>
  );
}

/** "42 min" · "1 h 12 min" */
export function lengthParts(sec: number) {
  const m = Math.round(sec / 60);
  return m >= 60 ? { h: Math.floor(m / 60), m: m % 60 } : { h: 0, m };
}
