// Ambient (1.5 CR-58): a full-screen picture for when you listen and don't touch the computer. The cover, a clock, the
// song and its progress over a blurred, darkened copy of the cover. Always dark, no buttons, no pointer. Any input
// leaves (ambient-input.ts) and goes back to where it came from. Every minute the block moves a little (OLED screens).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { t } from "../i18n";
import { formatToday, formatWallClock } from "../i18n/format";
import { artIdOf, artUrl, useArtVersion } from "../library/albums";
import { getPlayerState, usePlayer, usePosition } from "../library/player";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { usePrefs } from "../prefs/prefs";
import { cssMs } from "../ui/cssTime";
import { Icon } from "../ui/Icon";
import { ambientHost } from "./ambient-host";
import { makeGround } from "./ambient-ground";
import { watchLeave } from "./ambient-input";
import { exitAmbient, exitFullScreen, useFullScreen } from "./modes";
import "./ambient.css";

type Track = NonNullable<ReturnType<typeof getPlayerState>["track"]>;
interface Scene {
  key: string;
  track: Track;
  ground: HTMLCanvasElement | null;
}

/** Where the block stands, minute by minute: eight places, at most 8 px from the middle. */
const PLACES = [[0, 0], [1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]] as const;
/** a cover that takes longer is not waited for */
const COVER_WAIT_MS = 2500;
const RETRY_MS = 1200;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Ambient() {
  const { amb } = useFullScreen();
  return amb ? <Screen /> : null;
}

function Screen() {
  const ref = useRef<HTMLDialogElement>(null);
  // read before this screen hides what is behind it
  const [was] = useState(() => document.activeElement as HTMLElement | null);
  const live = usePlayer();
  const playing = live.state === "playing" && !live.outputLost;
  // at the end of the queue the player has no song any more: the last one stays, paused
  const [last, setLast] = useState(live.track);
  if (live.track && live.track !== last) setLast(live.track);
  const track = live.track ?? last;
  const empty = !live.track && !live.canPlay;
  useAwake(playing);

  // modal, the focus in it, and back to where it was
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.focus();
    const stop = watchLeave(exitAmbient);
    return () => {
      stop();
      d.close();
      if (was?.isConnected) was.focus();
    };
  }, [was]);
  // emptied from elsewhere: nothing left to show
  useEffect(() => {
    if (empty) exitFullScreen();
  }, [empty]);

  const scenes = useScenes(ref, track);
  const minute = useMinute();
  const [x, y] = PLACES[Math.floor(minute.getTime() / 60_000) % PLACES.length];
  if (!track) return null;
  return (
    <dialog
      ref={ref}
      className="amb"
      data-theme="dark"
      tabIndex={-1}
      aria-label={track.artist ? t("amb.region", { title: track.title, artist: track.artist }) : `${t("lm.amb")}: ${track.title}`}
      onCancel={(e) => e.preventDefault()}
    >
      {scenes.map((s) => (
        <Ground key={s.key} canvas={s.ground} />
      ))}
      <div className="amb-block" style={{ "--amb-x": x, "--amb-y": y } as CSSProperties}>
        <div className="amb-art">
          {scenes.map((s) => {
            const id = artIdOf(s.track);
            return (
              <div key={s.key} className="amb-layer">
                {id ? <AlbumArtLive id={id} px={600} /> : <CoverPlaceholder />}
              </div>
            );
          })}
        </div>
        <div className="amb-col">
          <Clock now={minute} />
          <div className="amb-line" />
          <div className="amb-songs">
            {scenes.map((s, i) => (
              <Song key={s.key} track={s.track} playing={playing} leaving={i < scenes.length - 1} />
            ))}
          </div>
          <Progress />
        </div>
      </div>
    </dialog>
  );
}

/** One picture per song. The next one fades in over the last when its cover is ready. */
function useScenes(ref: React.RefObject<HTMLDialogElement | null>, track: Track | null): Scene[] {
  const version = useArtVersion();
  const [scenes, setScenes] = useState<Scene[]>([]);
  const artId = artIdOf(track);
  const key = track ? `${track.id}:${artId ?? ""}:${version}` : "";
  const ground = useRef<{ key: string; canvas: HTMLCanvasElement | null }>({ key: "", canvas: null });
  const now = useRef(track);
  now.current = track;

  useEffect(() => {
    if (!key) return;
    let gone = false;
    let timer = 0;
    const show = (canvas: HTMLCanvasElement | null) => {
      if (gone || !now.current) return;
      const next = { key, track: now.current, ground: canvas };
      const fade = reduced() ? 0 : cssMs("--amb-fade-ms");
      setScenes((was) => (fade && was.length ? [was[was.length - 1], next] : [next]));
      if (fade) timer = window.setTimeout(() => setScenes([next]), fade);
    };
    const artKey = `${artId ?? ""}:${version}`;
    if (!artId) show(null);
    else if (ground.current.key === artKey) show(ground.current.canvas); // the next song of the same album
    else
      void load(artId, version).then((img) => {
        if (gone) return;
        const css = getComputedStyle(ref.current!);
        const canvas = img ? makeGround(img, css.getPropertyValue("--art-veil"), css.getPropertyValue("color")) : null;
        ground.current = { key: img ? artKey : "", canvas };
        show(canvas);
      });
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // a retag changes the words of the song that plays, without a fade
  return scenes.map((s) => (track && s.key === key ? { ...s, track } : s));
}

/** The cover, once the large one is there too. null: none, or not now. */
async function load(id: number, version: number): Promise<HTMLImageElement | null> {
  const get = async (px: 256 | 600, retry = "") => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    // its own address: without "cors" the browser may hold an answer that can't be read
    img.src = `${artUrl(id, px, version)}&amb=1${retry}`;
    await img.decode();
    return img;
  };
  const both = async () => {
    const plain = new Image(); // the one the cover itself asks for
    plain.src = artUrl(id, 600, version);
    const [small] = await Promise.all([get(256).catch(() => new Promise((r) => window.setTimeout(r, RETRY_MS)).then(() => get(256, "&r=1"))), plain.decode().catch(() => undefined)]);
    return small;
  };
  return Promise.race([both().catch(() => null), new Promise<null>((r) => window.setTimeout(() => r(null), COVER_WAIT_MS))]);
}

function Ground({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (canvas) ref.current!.replaceChildren(canvas.parentElement ? copy(canvas) : canvas);
  }, [canvas]);
  return <div ref={ref} className="amb-ground amb-layer" aria-hidden />;
}
function copy(c: HTMLCanvasElement) {
  const d = document.createElement("canvas");
  d.width = c.width;
  d.height = c.height;
  d.getContext("2d")!.drawImage(c, 0, 0);
  return d;
}

function Clock({ now }: { now: Date }) {
  const [h24, setH24] = useState<boolean | null>(null);
  useEffect(() => void ambientHost.clock24().then(setH24), []);
  return (
    <>
      <time className="amb-clock" dir="ltr">{h24 === null ? "\u00a0" : formatWallClock(now, h24)}</time>
      <span className="t-title-2 amb-soft">{formatToday(now)}</span>
    </>
  );
}

function Song({ track, playing, leaving }: { track: Track; playing: boolean; leaving: boolean }) {
  const sub = [track.artist, track.album].filter(Boolean).join(" · ");
  return (
    <div className="amb-song amb-layer" data-leaving={leaving || undefined} aria-hidden={leaving || undefined}>
      <p className="amb-title">
        {playing ? null : <Icon name="pause" size="xl" className="amb-pause" />}
        <span dir="auto">{track.title}</span>
      </p>
      {sub ? <p className="t-title-2 amb-soft amb-sub" dir="auto">{sub}</p> : null}
    </div>
  );
}

/** Moves once a second; can't be clicked. */
function Progress() {
  const { durationMs, track } = usePlayer();
  const pos = Math.floor(usePosition(1000) / 1000) * 1000;
  const dur = durationMs || (track?.durationSec ?? 0) * 1000;
  const at = !track ? 1 : dur ? Math.min(1, pos / dur) : 0; // no song: the last one is over
  return (
    <div className="amb-bar" dir="ltr" aria-hidden>
      <div style={{ "--amb-at": at } as CSSProperties} />
    </div>
  );
}

/** The minute that shows, from the first moment of it. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20);
    };
    const seen = () => {
      window.clearTimeout(timer);
      tick();
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20);
    document.addEventListener("visibilitychange", seen); // after sleep
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
  return now;
}

/** N23: the screen stays on only while Ambient is open and seen, music plays and the setting is on. */
function useAwake(playing: boolean) {
  const { ambAwake } = usePrefs();
  const on = playing && ambAwake;
  useEffect(() => {
    if (!on) return;
    const ask = () => void ambientHost.awake(document.visibilityState === "visible");
    ask();
    // hidden to the tray, the app lets go by itself; shown again, ask again
    document.addEventListener("visibilitychange", ask);
    window.addEventListener("focus", ask);
    return () => {
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener("focus", ask);
      void ambientHost.awake(false);
    };
  }, [on]);
}
