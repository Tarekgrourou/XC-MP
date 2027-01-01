// XC-PlayBar: now playing · transport + seek (center column 480 / 400) · output · volume · queue · mini player · full screen.
// Driven by the Rust engine (src/library/player.ts). The browser preview has no engine: nothing plays there.
// Listening modes (PB-06): the artwork opens the last mode used (Settings › Window); each mode has its own button.
import { num, t } from "../i18n";
import { FavoriteButton } from "../ui/Favorite";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { IconButton, Slider } from "../ui/controls";
import { formatTime } from "../i18n/format";
import { player, usePlayer, useQueue, type OutputDevice, type RepeatMode } from "../library/player";
import { useSeek } from "../library/use-seek";
import { wheelNotches } from "../library/seek";
import { getPrefs, setPrefs, usePrefs } from "../prefs/prefs";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { useBreakpoint } from "./breakpoints";
import { openFullScreen, openLastMode, openMini } from "../modes/modes";

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "all", all: "one", one: "off" };

interface Props {
  queueOpen: boolean;
  onToggleQueue: () => void;
}

/** Device menu (S-10 "Choose output"). Minimal popover until XC-Menu lands in Stage 5. */
function OutputMenu({ current, onClose }: { current: string | null; onClose: () => void }) {
  const [devices, setDevices] = useState<OutputDevice[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void player.outputs().then(setDevices);
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const choose = (id: string | null) => {
    setPrefs({ outputId: id });
    void player.setOutput(id);
    onClose();
  };
  return (
    <div ref={ref} className="pb-menu" role="menu" aria-label={t("pb.output")}>
      <button type="button" role="menuitemradio" aria-checked={current === null} className="pb-menu-item t-body" onClick={() => choose(null)}>
        <Icon name="speaker" size="sm" />
        {t("pb.systemDefault")}
      </button>
      {devices === null ? <p className="t-meta pb-menu-note">{t("pb.lookingForDevices")}</p> : null}
      {devices?.map((d) => (
        <button key={d.id} type="button" role="menuitemradio" aria-checked={current === d.id} className="pb-menu-item t-body" onClick={() => choose(d.id)}>
          <Icon name={current === d.id ? "check" : "speaker"} size="sm" />
          <span dir="auto">{d.name}</span>
        </button>
      ))}
    </div>
  );
}

/** CR-35: shuffle and repeat. On is a filled pill with the state in a word. The slot always has the width of the
    longest word (the hidden pills hold it), so a change never moves the transport. */
function ModeButton({ icon, label, shortcut, word, words, onClick }: { icon: IconName; label: string; shortcut: string; word: string | null; words: string[]; onClick: () => void }) {
  const { modeWords } = useBreakpoint();
  return (
    <button type="button" className="pb-mode" aria-label={label} title={`${label} (${shortcut})`} onClick={onClick}>
      {modeWords
        ? words.map((w) => (
            <span key={w} className="pb-pill" data-room aria-hidden>
              <Icon name={icon} size="md" />
              <span className="t-badge">{w}</span>
            </span>
          ))
        : null}
      <span className="pb-pill" data-on={word !== null || undefined}>
        <Icon name={icon} size="md" />
        {modeWords && word ? <span className="t-badge">{word}</span> : null}
      </span>
    </button>
  );
}

/** CR-36: Queue and the number of tracks still to come (added by you, then the rest of the context). */
function QueueButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const q = useQueue();
  const { queueWord } = useBreakpoint();
  const count = num((q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0));
  return (
    <button type="button" className="pb-queue" aria-pressed={open} aria-label={`${t("pb.queue")} ${count}`} title={t(open ? "pb.queue.hide" : "pb.queue.show")} onClick={onToggle}>
      <Icon name="queue" size="md" className="mirror" />
      {queueWord ? <span className="t-body-strong">{t("pb.queue")}</span> : null}
      <span className="t-tech">{count}</span>
    </button>
  );
}

export function PlayBar({ queueOpen, onToggleQueue }: Props) {
  const prefs = usePrefs();
  const volumeRef = useVolumeWheel();
  const live = usePlayer();

  const [showRemaining, setShowRemaining] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  // volume / mute from prefs → engine
  useEffect(() => {
    if (player.available) void player.setVolume(prefs.volume, prefs.muted);
  }, [prefs.volume, prefs.muted]);
  // saved output device → engine (once)
  useEffect(() => {
    if (player.available && prefs.outputId) void player.setOutput(prefs.outputId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { track, shuffle, repeat } = live;
  const artId = artIdOf(track);
  const durMs = live.durationMs || (track?.durationSec ?? 0) * 1000;
  const seek = useSeek(durMs);
  const { posMs } = seek;
  const playing = live.state === "playing";
  const nothing = !track;
  const outputName = live.output?.name;
  const quality = track?.format;

  return (
    <footer className="playbar" aria-label={t("pb.region")}>
      <div className="pb-now">
        <button
          type="button"
          className="pb-art"
          disabled={nothing}
          aria-label={prefs.lmArtLast && prefs.lmLast === "mini" ? t("lm.mini") : t("lm.artFs")}
          title={prefs.lmArtLast && prefs.lmLast === "mini" ? `${t("lm.mini")} (Ctrl M)` : `${t("lm.artFs")} (F11)`}
          onClick={openLastMode}
        >
          {artId ? <AlbumArtLive id={artId} px={256} /> : <CoverPlaceholder />}
        </button>
        <div className="pb-now-text" aria-live="polite">
          {track ? (
            <>
              <span className="t-body-strong pb-title meta" dir="auto">{track.title}</span>
              {track.artist ? <span className="t-meta pb-artist meta" dir="auto">{track.artist}</span> : null}
            </>
          ) : (
            <span className="t-meta pb-artist">{t("pb.nothing")}</span>
          )}
        </div>
        {/* a file opened from Windows that is not in the library (negative id) takes no heart */}
        {track && track.id >= 0 ? <FavoriteButton kind="track" id={track.id} on={track.favorite} name={track.title} size="sm" /> : null}
      </div>

      {/* Transport, seek and times never mirror (README § RTL). */}
      <div className="pb-center" dir="ltr">
        <div className="pb-transport">
          <ModeButton
            icon="shuffle"
            label={t(shuffle ? "pb.shuffle.on" : "pb.shuffle.off")}
            shortcut="S"
            word={shuffle ? t("pb.word.on") : null}
            words={[t("pb.word.on")]}
            onClick={() => void player.setShuffle(!shuffle)}
          />
          <IconButton icon="prev" label={t("pb.previous")} shortcut="Ctrl ←" size="md" disabled={nothing} onClick={() => void player.previous()} />
          <IconButton
            icon={playing ? "pause" : "play"}
            label={t(playing ? "pb.pause" : "pb.play")}
            shortcut="Space"
            size="lg"
            look="solid-round"
            disabled={nothing && !live.canPlay}
            onClick={() => void player.toggle()}
          />
          <IconButton icon="next" label={t("pb.next")} shortcut="Ctrl →" size="md" disabled={nothing} onClick={() => void player.next()} />
          <ModeButton
            icon={repeat === "one" ? "repeat-one" : "repeat"}
            label={t(`pb.repeat.${repeat}`)}
            shortcut="R"
            word={repeat === "off" ? null : t(`pb.word.${repeat}`)}
            words={[t("pb.word.all"), t("pb.word.one")]}
            onClick={() => void player.setRepeat(NEXT_REPEAT[repeat])}
          />
        </div>
        <div className="pb-seek" ref={seek.barRef}>
          <span className="t-tech pb-time">{nothing ? "" : formatTime(posMs / 1000)}</span>
          <Slider
            className="pb-seek-slider"
            label={t("pb.seek")}
            {...seek.slider}
            valueText={(v) => t("pb.seekValue", { pos: formatTime((v * durMs) / 1000), dur: formatTime(durMs / 1000) })}
          />
          <button
            type="button"
            className="t-tech pb-time pb-time-end"
            aria-label={t(showRemaining ? "pb.showingRemaining" : "pb.showingLength")}
            onClick={() => setShowRemaining(!showRemaining)}
          >
            {nothing ? "" : showRemaining ? `−${formatTime((durMs - posMs) / 1000)}` : formatTime(durMs / 1000)}
          </button>
        </div>
      </div>

      <div className="pb-right">
        <div className="pb-output-wrap">
          <button
            type="button"
            className="pb-output"
            data-lost={live.outputLost || undefined}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t(quality ? "pb.outputLabelQ" : "pb.outputLabel", { name: live.outputLost ? t("pb.outputDisconnected") : (outputName ?? t("pb.systemDefault")), quality: quality ?? "" })}
            onClick={() => player.available && setMenuOpen(!menuOpen)}
          >
            <Icon name={live.outputLost ? "warn" : "speaker"} size="md" />
            <span className="pb-output-text">
              <span className="t-meta pb-output-device" dir="auto">{live.outputLost ? t("pb.noOutput") : (outputName ?? t("pb.systemDefault"))}</span>
              {quality ? <span className="t-tech pb-output-quality" dir="ltr">{quality}</span> : null}
            </span>
            <Icon name="down" size="xs" />
          </button>
          {menuOpen ? <OutputMenu current={prefs.outputId} onClose={() => setMenuOpen(false)} /> : null}
        </div>
        <div className="pb-volume" dir="ltr" ref={volumeRef}>
          <IconButton
            icon={prefs.muted || prefs.volume === 0 ? "mute" : "vol"}
            label={t(prefs.muted ? "pb.unmute" : "pb.mute")}
            shortcut="M"
            size="md"
            onClick={() => setPrefs({ muted: !prefs.muted })}
          />
          <Slider
            className="pb-vol-slider"
            label={t("pb.volume")}
            value={prefs.muted ? 0 : prefs.volume}
            onChange={(v) => setPrefs({ muted: false, volume: v })}
            step={0.05}
            valueText={(v) => `${Math.round(v * 100)} %`}
          />
        </div>
        <QueueButton open={queueOpen} onToggle={onToggleQueue} />
        <IconButton icon="miniwin" label={t("lm.mini")} shortcut="Ctrl M" size="md" disabled={nothing} onClick={openMini} />
        <IconButton icon="m-fs" label={t("lm.fs")} shortcut="F11" size="md" disabled={nothing} onClick={openFullScreen} />
      </div>
    </footer>
  );
}

/** C1: the mouse wheel over the volume control changes the volume: 5 % a notch, 1 % with Shift; wheel up
    unmutes. Touchpads send small deltas: they add up to notches. The seek bar has its own (use-seek.ts). */
function useVolumeWheel() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let rest = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = wheelNotches(rest, e);
      rest = w.rest;
      if (!w.notches) return;
      const p = getPrefs();
      if (p.muted && w.notches < 0) return;
      const step = e.shiftKey ? 0.01 : 0.05;
      const volume = Math.round(Math.min(1, Math.max(0, p.volume + w.notches * step)) * 100) / 100;
      setPrefs({ volume, muted: false });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  return ref;
}
