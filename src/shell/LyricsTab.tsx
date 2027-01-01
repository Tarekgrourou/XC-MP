// Right panel · Lyrics, also beside the full-screen player (1.4 CR-40): each state has its own screen. Read when the track
// changes, from the file's tags or the .lrc next to it (lyrics.rs). Timed lyrics follow playback: the active line is
// text.primary 600, past lines text.muted, upcoming lines text.secondary, colours fade over duration-slow, and the active line
// scrolls to 38 % of the panel.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { player, usePlayer } from "../library/player";
import { usingRealLibrary } from "../library/client";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { Button } from "../ui/controls";

interface Lyrics {
  lines: [number, string][];
  text: string;
  synced: boolean;
}

/** `track_lyrics` (1.4 N15): which of the panel's states it is, with the lyrics when there are any. */
type LyricsResult = ({ kind: "lyrics" } & Lyrics) | { kind: "instrumental" | "none" | "error" };

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
/** A read shorter than this never shows Loading; after Try again it shows at least this long. */
const LOADING_MS = 200;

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

/** A state without lyrics: icon, heading, one line, sometimes a button. */
function Message({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="rp-scroll rp-empty">
      <Icon name={icon} size="xl" />
      <p className="t-heading">{title}</p>
      {body ? <p className="t-body rp-empty-note">{body}</p> : null}
      {children}
    </div>
  );
}

/** Timed lines as buttons with one tab stop (↑ ↓ Home End move, Enter goes there). They follow the song until the user
    scrolls or moves through them; Back to current line, a pressed line or a new track follow again. */
function SyncedLines({ lines, title, full, seq }: { lines: [number, string][]; title: string; full: boolean; seq: number }) {
  const active = useActiveLine(lines);
  const [following, setFollowing] = useState(true);
  const [stop, setStop] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const line = (i: number) => boxRef.current?.querySelector<HTMLElement>(`button[data-lyr="${i}"]`);
  const words = useMemo(() => lines.flatMap(([, text], i) => (text ? [i] : [])), [lines]);

  useEffect(() => setFollowing(true), [seq]);
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !following) return;
    const el = active < 0 ? null : box.querySelector<HTMLElement>(`[data-lyr="${active}"]`);
    box.scrollTo({ top: el ? Math.max(0, el.offsetTop - box.clientHeight * 0.38) : 0, behavior: reduced() ? "auto" : "smooth" });
  }, [active, following]);

  // only the user's own input ends following: a wheel, touch, the scroll bar or keys. The list's own scrolling sends none of them
  const byHand = () => {
    const box = boxRef.current;
    if (box && box.scrollHeight > box.clientHeight) setFollowing(false);
  };
  const go = (i: number) => {
    setFollowing(true);
    setStop(-1);
    void player.seek(lines[i][0]);
  };
  // the line being sung, in a pause the one before it
  const current = words.filter((i) => i <= active).pop() ?? words[0];
  // Tab lands there, or on the line the keys went to
  const tab = stop >= 0 ? stop : current;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "PageDown" || e.key === "PageUp") return byHand();
    const at = words.indexOf(Number((document.activeElement as HTMLElement | null)?.dataset.lyr ?? -1));
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? words.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const i = words[Math.max(0, Math.min(words.length - 1, to))];
    byHand();
    setStop(i);
    line(i)?.focus();
  };
  return (
    <div className="lyr-box">
      <div
        ref={boxRef}
        className={full ? "rp-scroll lyr lyr-full" : "rp-scroll lyr"}
        role="group"
        aria-label={t("lyrics.label", { title })}
        onWheel={(e) => e.deltaY && !e.ctrlKey && byHand()}
        onTouchMove={byHand}
        onPointerDown={(e) => e.target === e.currentTarget && onScrollBar(e) && byHand()}
        onKeyDown={onKeyDown}
      >
        <p className="t-meta lyr-note">{t("lyrics.synced.note")}</p>
        {lines.map(([, text], i) => {
          const look = {
            "data-lyr": i,
            className: `${i === active ? (full ? "t-np-title" : "t-heading") : full ? "t-title-1" : "t-body"} lyr-line`,
            "data-state": i === active ? "on" : i < active ? "past" : "next",
            dir: "auto",
          };
          // a pause in the song: a gap, nothing to press
          if (!text) return <span key={i} {...look} data-gap> </span>;
          return (
            <button key={i} type="button" {...look} aria-current={i === active || undefined} tabIndex={i === tab ? 0 : -1} onClick={() => go(i)}>
              {text}
            </button>
          );
        })}
      </div>
      {following ? null : (
        <Button
          className="lyr-back"
          onClick={() => {
            setFollowing(true);
            setStop(-1);
            // the button goes away: the focus goes to the line it is named after
            line(current)?.focus({ preventScroll: true });
          }}
        >
          {t("lyrics.back")}
        </Button>
      )}
    </div>
  );
}

/** Is the pointer on the element's own scroll bar? (at its end edge: left in Arabic) */
function onScrollBar(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const x = e.clientX - el.getBoundingClientRect().left - el.clientLeft;
  return x < 0 || x >= el.clientWidth;
}

/** `full`: the full-screen player's side panel (active line np-title, others title-1; TOKEN-AUDIT build mapping). */
export function LyricsTab({ variant = "panel" }: { variant?: "panel" | "full" } = {}) {
  const full = variant === "full";
  const { track, seq } = usePlayer();
  const [found, setFound] = useState<LyricsResult | null>(null);
  const [slow, setSlow] = useState(false);
  const [retry, setRetry] = useState({ id: 0, n: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const inside = useRef(false);
  const waiting = useRef(false);
  const id = track?.id;
  const tries = retry.id === id ? retry.n : 0;

  useEffect(() => {
    setFound(null);
    setSlow(tries > 0);
    if (id === undefined) return;
    if (!usingRealLibrary) return setFound({ kind: "none" });
    let live = true;
    const timer = window.setTimeout(() => setSlow(true), LOADING_MS);
    const read = invoke<LyricsResult>("track_lyrics", { id }).catch((): LyricsResult => ({ kind: "error" }));
    void Promise.all([read, tries > 0 ? wait(LOADING_MS) : null]).then(([r]) => {
      window.clearTimeout(timer);
      if (live) setFound(r);
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [id, tries]);
  // a focused line or Try again goes away with its state: the focus waits on the panel, then goes to what came
  // (in full screen the keys work only while the focus is in the player)
  useEffect(() => {
    const root = rootRef.current;
    if (!found) {
      waiting.current = inside.current && !root?.contains(document.activeElement);
      if (waiting.current) root?.focus();
      return;
    }
    if (!waiting.current) return;
    waiting.current = false;
    if (document.activeElement !== root) return; // moved on meanwhile
    (root?.querySelector<HTMLElement>("button[tabindex='0'], .rp-empty button, .lyr[tabindex='0']") ?? root)?.focus();
  }, [found]);

  const state = () => {
    if (!track) return <Message icon="lyrics" title={t("lyrics.nothing")} />;
    if (!found)
      return slow ? (
        <div className="rp-scroll lyr" aria-busy>
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="lyr-skel" aria-hidden />)}
          <p className="t-meta lyr-note" role="status">{t("lyrics.loading")}</p>
        </div>
      ) : (
        <div className="rp-scroll" aria-busy />
      );
    if (found.kind === "lyrics") {
      if (found.synced) return <SyncedLines lines={found.lines} title={track.title} full={full} seq={seq} />;
      return (
        <div className={full ? "rp-scroll lyr lyr-full" : "rp-scroll lyr"} tabIndex={0} role="group" aria-label={t("lyrics.label", { title: track.title })}>
          <p className="t-meta lyr-note">{t("lyrics.plain.note")}</p>
          <p className={full ? "t-title-2 lyr-plain" : "t-body lyr-plain"} dir="auto">{found.text}</p>
        </div>
      );
    }
    if (found.kind === "instrumental") return <Message icon="note" title={t("lyrics.instr.title")} body={t("lyrics.instr.body")} />;
    if (found.kind === "none") return <Message icon="lyrics" title={t("lyrics.none.title")} body={t("lyrics.none.body")} />;
    return (
      <Message icon="warn" title={t("lyrics.error.title")} body={t("lyrics.error.body")}>
        <Button
          className="lyr-retry"
          onClick={() => {
            setSlow(true);
            setFound(null);
            setRetry({ id: track.id, n: tries + 1 });
          }}
        >
          {t("lyrics.retry")}
        </Button>
      </Message>
    );
  };
  return (
    // React sends no blur while it changes the page, so `inside` stays true when a focused line is taken away
    <div ref={rootRef} className="lyr-root" tabIndex={-1} onFocus={() => void (inside.current = true)} onBlur={() => void (inside.current = false)}>
      {state()}
    </div>
  );
}
