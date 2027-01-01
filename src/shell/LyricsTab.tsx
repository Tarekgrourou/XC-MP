// Right panel · Lyrics (XC-RightPanel: lyrics lines / empty state). Embedded lyrics only, read when the track
// changes. Timestamped (LRC) lyrics follow playback as in the prototype: the active line is text.primary 600,
// past lines text.muted, upcoming lines text.secondary, colours fade over duration-slow, and the active line
// scrolls to 38 % of the panel unless the user scrolled in the last 4 s. Plain text otherwise.
import { useEffect, useRef, useState } from "react";
import { usePlayer } from "../library/player";
import { usingRealLibrary } from "../library/client";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";

interface Lyrics {
  lines: [number, string][];
  text: string;
  synced: boolean;
}

/** `track_lyrics` (1.4 N15): which of the panel's states it is, with the lyrics when there are any. */
type LyricsResult = ({ kind: "lyrics" } & Lyrics) | { kind: "instrumental" | "none" | "error" };

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Index of the active line; re-renders only when it changes (not every frame). */
function useActiveLine(lines: [number, string][] | null) {
  const s = usePlayer();
  const [active, setActive] = useState(-1);
  const at = useRef({ pos: s.positionMs, t: performance.now(), playing: s.state === "playing" });
  at.current = { pos: s.positionMs, t: performance.now(), playing: s.state === "playing" };
  useEffect(() => {
    if (!lines || !lines.length) return setActive(-1);
    let raf = 0;
    const find = () => {
      const pos = at.current.pos + (at.current.playing ? performance.now() - at.current.t : 0);
      let lo = 0;
      let hi = lines.length - 1;
      let idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lines[mid][0] <= pos) {
          idx = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      setActive((a) => (a === idx ? a : idx));
      if (at.current.playing) raf = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(raf);
  }, [lines, s.state, s.positionMs]);
  return active;
}

/** `full`: the full-screen player's side panel (active line np-title, others title-1; TOKEN-AUDIT build mapping). */
export function LyricsTab({ variant = "panel" }: { variant?: "panel" | "full" } = {}) {
  const full = variant === "full";
  const s = usePlayer();
  const track = s.track;
  const [lyr, setLyr] = useState<Lyrics | null | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  const userAt = useRef(0);

  useEffect(() => {
    setLyr(undefined);
    if (!track || !usingRealLibrary) return setLyr(null);
    let live = true;
    void invoke<LyricsResult>("track_lyrics", { id: track.id }).then(
      (l) => live && setLyr(l.kind === "lyrics" ? l : null),
      () => live && setLyr(null),
    );
    return () => {
      live = false;
    };
  }, [track?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const synced = lyr?.synced ? lyr.lines : null;
  const active = useActiveLine(synced);
  useEffect(() => {
    if (active < 0 || Date.now() - userAt.current < 4000) return;
    const box = scrollRef.current;
    const el = box?.querySelector<HTMLElement>(`[data-lyr="${active}"]`);
    if (!box || !el) return;
    box.scrollTo({ top: Math.max(0, el.offsetTop - box.clientHeight * 0.38), behavior: reduced() ? "auto" : "smooth" });
  }, [active]);

  if (!track) {
    return (
      <div className="rp-scroll rp-empty">
        <Icon name="lyrics" size="xl" />
        <p className="t-heading">{t("lyrics.nothing")}</p>
      </div>
    );
  }
  if (lyr === undefined) return <div className="rp-scroll" aria-busy />;
  if (lyr === null) {
    return (
      <div className="rp-scroll rp-empty">
        <Icon name="lyrics" size="xl" />
        <p className="t-heading">{t("lyrics.none.title")}</p>
        <p className="t-body rp-empty-note">{t("lyrics.none.body")}</p>
      </div>
    );
  }
  return (
    <div
      ref={scrollRef}
      className={full ? "rp-scroll lyr lyr-full" : "rp-scroll lyr"}
      onWheel={() => (userAt.current = Date.now())}
      onTouchMove={() => (userAt.current = Date.now())}
      onKeyDown={() => (userAt.current = Date.now())}
      tabIndex={0}
      aria-label={t("lyrics.label", { title: track.title })}
    >
      {synced ? (
        <>
          <span className="t-caption lyr-caption">{t("lyrics.synced", { title: track.title })}</span>
          {synced.map(([, text], i) => (
            <span
              key={i}
              data-lyr={i}
              className={`${i === active ? (full ? "t-np-title" : "t-heading") : full ? "t-title-1" : "t-body"} lyr-line`}
              data-state={i === active ? "on" : i < active ? "past" : "next"}
              data-gap={text === "" || undefined}
              aria-current={i === active || undefined}
              dir="auto"
            >
              {text || " "}
            </span>
          ))}
        </>
      ) : (
        <p className={full ? "t-title-2 lyr-plain" : "t-body lyr-plain"} dir="auto">
          {lyr.text}
        </p>
      )}
    </div>
  );
}
