// XC-MiniPlayer · full screen (PB-05): artwork, title, artist · album · year, quality → device, seek, transport and
// favorite; L lyrics / Q queue open a side panel. Follows the theme (D-07), tokens only, no tinted background
// (the app does not extract artwork colors). Controls fade after 3 s without input, unless a panel is open.
// Without input for 3 minutes (Settings) while music plays and no panel is open, Ambient starts (1.5 CR-58).
// A modal <dialog>: the library behind it is inert, focus stays inside and returns to the opener on exit.
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { FavoriteButton } from "../ui/Favorite";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { LyricsTab } from "../shell/LyricsTab";
import { FsQueue } from "./FsQueue";
import { formatTime } from "../i18n/format";
import { player, usePlayer, type RepeatMode } from "../library/player";
import { useSeek } from "../library/use-seek";
import { useBreakpoint } from "../shell/breakpoints";
import { usePrefs } from "../prefs/prefs";
import { closeFsPanel, exitFullScreen, openAmbient, openMini, toggleFsPanel, useFullScreen } from "./modes";
import "./fullscreen.css";
import { cssMs } from "../ui/cssTime";

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "all", all: "one", one: "off" };

function Art({ artId, title }: { artId?: number; title?: string }) {
  return artId ? <AlbumArtLive id={artId} px={600} className="fs-art" title={title} /> : <span className="fs-art"><CoverPlaceholder /></span>;
}

export function FullScreenPlayer() {
  const { open } = useFullScreen();
  return open ? <FullScreen /> : null;
}

function FullScreen() {
  const { panel, amb } = useFullScreen();
  const { ambIdle } = usePrefs();
  const live = usePlayer();
  const ref = useRef<HTMLDialogElement>(null);
  const [idle, setIdle] = useState(false);
  const timer = useRef(0);
  const narrow = useBreakpoint().transport === "narrow"; // np-title under 1280 (tokens.json)

  const { track, shuffle, repeat } = live;
  const durMs = live.durationMs || (track?.durationSec ?? 0) * 1000;
  const seek = useSeek(durMs, !!amb);
  const { posMs } = seek;
  const playing = live.state === "playing";
  const device = live.outputLost ? t("pb.noOutput") : (live.output?.name ?? t("pb.systemDefault"));

  // modal, focus in, focus back to the opener on exit
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLElement>(".fs-play")?.focus();
    // the opener may be gone (a menu item): fall back to the play-bar artwork, which opens this mode again
    return () => (opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>(".pb-art"))?.focus();
  }, []);
  // a panel closed with the focus in it (Q, L, Esc): keep the focus in the dialog, or its keys stop working
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>(".fs-play")?.focus();
  }, [panel]);
  // nothing left to show (queue ended and cleared): leave full screen, but not while Ambient shows the last song
  useEffect(() => {
    if (!live.track && !amb) exitFullScreen();
  }, [live.track, amb]);

  // idle: controls fade after 3 s without pointer or key input; never while a side panel is open
  const ambient = useRef(0);
  const ambientMs = playing && !panel && !amb && ambIdle !== "off" ? Number(ambIdle) * 60_000 : 0;
  const restartAmbient = () => {
    window.clearTimeout(ambient.current);
    if (ambientMs) ambient.current = window.setTimeout(() => openAmbient(true), ambientMs);
  };
  const wake = () => {
    restartAmbient();
    setIdle(false);
    window.clearTimeout(timer.current);
    const ms = cssMs("--fs-idle-ms", 3000);
    timer.current = window.setTimeout(() => setIdle(true), ms);
  };
  useEffect(() => {
    wake();
    return () => window.clearTimeout(timer.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // its own timer beside the 3-second one: the same input restarts both, and so do play, a closed panel and Settings
  useEffect(() => {
    restartAmbient();
    return () => window.clearTimeout(ambient.current);
  }, [ambientMs]); // eslint-disable-line react-hooks/exhaustive-deps
  // the browser also reports a "move" when the page changes under a pointer that stands still
  const at = useRef("");
  const onMove = (e: React.PointerEvent) => {
    const p = `${e.screenX},${e.screenY}`;
    if (p === at.current) return;
    at.current = p;
    wake();
  };

  const onKey = (e: React.KeyboardEvent) => {
    wake();
    const typing = (e.target as HTMLElement).closest("input, textarea");
    if (e.key === "Escape") {
      e.preventDefault();
      return panel ? closeFsPanel() : exitFullScreen();
    }
    if (typing || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === "l") return (e.preventDefault(), toggleFsPanel("lyrics"));
    if (k === "q") return (e.preventDefault(), toggleFsPanel("queue"));
  };

  if (!track) return null;
  const meta = [track.artist, track.album, track.year ? String(track.year) : ""].filter(Boolean);

  return (
    <dialog
      ref={ref}
      className="fs"
      aria-label={t("fs.region")}
      data-idle={(idle && !panel) || undefined}
      data-side={panel ?? undefined}
      onCancel={(e) => e.preventDefault()}
      onKeyDown={onKey}
      data-under={amb ?? undefined}
      onPointerMove={onMove}
      onPointerDown={wake}
      onWheel={wake}
    >
      <div className="fs-top fs-chrome">
        <button type="button" className="fs-library t-body-strong" title={`${t("fs.libraryTip")} (Esc)`} /* strings-ok: shortcut */ onClick={exitFullScreen}>
          <Icon name="back" size="md" className="mirror" />
          {t("fs.library")}
        </button>
        <span className="fs-spacer" />
        <span className="t-meta fs-muted fs-keys">{t("fs.keys")}</span>
        <IconButton icon="lyrics" label={t("rp.tab.lyrics")} shortcut="L" size="md" pressed={panel === "lyrics"} onClick={() => toggleFsPanel("lyrics")} />
        <IconButton icon="queue" label={t("rp.tab.queue")} shortcut="Q" size="md" mirror pressed={panel === "queue"} onClick={() => toggleFsPanel("queue")} />
        <IconButton icon="clock" label={t("lm.amb")} shortcut="Shift F11" size="md" onClick={() => openAmbient()} />
        <IconButton icon="miniwin" label={t("lm.mini")} shortcut="Ctrl M" size="md" onClick={openMini} />
        <IconButton icon="m-fsx" label={t("fs.exit")} shortcut="F11" size="md" onClick={exitFullScreen} />
      </div>

      <div className="fs-main">
        <div className="fs-hero">
          <Art artId={artIdOf(track)} title={track.album ?? track.title} />
          <div className="fs-meta">
            <span className="t-label fs-state" data-playing={playing || undefined}>
              <Icon name={playing ? "play" : "pause"} size="xs" />
              {t(playing ? "np.playing" : "np.paused")}
            </span>
            <h1 className={`${panel || narrow ? "t-np-title" : "t-np-hero"} fs-title`} dir="auto">{track.title}</h1>
            {meta.length ? <p className="t-title-2 fs-sub" dir="auto">{meta.join(" · ")}</p> : null}
            {track.format ? (
              <p className="t-meta fs-muted fs-quality">
                <span className="fs-dot" data-lost={live.outputLost || undefined} aria-hidden />
                <span dir="ltr">{t("fs.quality", { quality: track.format, device })}</span>
              </p>
            ) : null}
            {/* seek, times and transport never mirror (README § RTL) */}
            <div className="fs-seek fs-chrome" dir="ltr" ref={seek.barRef}>
              <span className="t-tech fs-time">{formatTime(posMs / 1000)}</span>
              <Slider
                className="fs-seek-slider"
                label={t("pb.seek")}
                {...seek.slider}
                valueText={(v) => t("pb.seekValue", { pos: formatTime((v * durMs) / 1000), dur: formatTime(durMs / 1000) })}
              />
              <span className="t-tech fs-time">{formatTime(durMs / 1000)}</span>
            </div>
            <div className="fs-transport fs-chrome" dir="ltr">
              <IconButton icon="shuffle" label={t("pb.shuffle")} shortcut="S" size="md" className="fs-btn" pressed={shuffle} onClick={() => void player.setShuffle(!shuffle)} />
              <IconButton icon="prev" label={t("pb.previous")} shortcut="Ctrl ←" size="md" className="fs-btn" onClick={() => void player.previous()} />
              <IconButton icon={playing ? "pause" : "play"} label={t(playing ? "pb.pause" : "pb.play")} shortcut="Space" size="lg" look="solid-round" className="fs-play" onClick={() => void player.toggle()} />
              <IconButton icon="next" label={t("pb.next")} shortcut="Ctrl →" size="md" className="fs-btn" onClick={() => void player.next()} />
              <IconButton
                icon="repeat"
                label={t(`pb.repeat.${repeat}`)}
                shortcut="R"
                size="md"
                className={`fs-btn${repeat === "one" ? " repeat-one" : ""}`}
                pressed={repeat !== "off"}
                onClick={() => void player.setRepeat(NEXT_REPEAT[repeat])}
              />
              <span className="fs-spacer" />
              {track.id >= 0 ? <FavoriteButton kind="track" id={track.id} on={track.favorite} name={track.title} size="md" /> : null}
            </div>
          </div>
        </div>
        {panel === "lyrics" ? (
          <div className="fs-side">
            <LyricsTab variant="full" />
          </div>
        ) : panel === "queue" ? (
          <FsQueue onLost={() => ref.current?.querySelector<HTMLElement>(".fs-play")?.focus()} />
        ) : null}
      </div>
    </dialog>
  );
}
