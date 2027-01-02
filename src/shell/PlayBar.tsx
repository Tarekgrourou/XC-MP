// XC-PlayBar (1.5 CR-56): now playing · transport + seek · output · volume · queue · listening modes.
// Driven by the Rust engine (src/library/player.ts). The browser preview has no engine: nothing plays there.
// Listening modes (PB-06, CR-58): one button opens their menu, which also holds the switch for what the artwork opens.
import { num, t } from "../i18n";
import { FavoriteButton } from "../ui/Favorite";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icon-names";
import { IconButton, Slider } from "../ui/controls";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { formatTime } from "../i18n/format";
import { player, usePlayer, useQueue, type RepeatMode } from "../library/player";
import { useSeek } from "../library/use-seek";
import { wheelNotches } from "../library/seek";
import { getPrefs, setPrefs, usePrefs } from "../prefs/prefs";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { useBreakpoint } from "./breakpoints";
import { OutputPicker } from "./OutputPicker";
import { useFullScreen, openAmbient, openFullScreen, openLastMode, openMini } from "../modes/modes";

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "all", all: "one", one: "off" };

interface Props {
  queueOpen: boolean;
  onToggleQueue: () => void;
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

/** Queue and the number of tracks still to come (added by you, then the rest of the context); nothing to come, no number. */
function QueueButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const q = useQueue();
  const left = (q?.upNext.length ?? 0) + (q?.contextRemaining ?? 0);
  return (
    <button type="button" className="pb-queue" aria-pressed={open} aria-label={left ? `${t("pb.queue")} ${num(left)}` : t("pb.queue")} title={t(open ? "pb.queue.hide" : "pb.queue.show")} onClick={onToggle}>
      <Icon name="queue" size="md" className="mirror" />
      {left ? <span className="t-tech">{num(left)}</span> : null}
    </button>
  );
}

/** CR-58: Mini player, Full screen, Ambient, and what a click on the artwork opens. */
function ModesButton({ nothing }: { nothing: boolean }) {
  const { lmArtLast } = usePrefs();
  const menu = useMenu();
  const entries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("lm.modes") },
    { id: "mini", icon: "miniwin", label: t("lm.mini"), sub: t("lm.mini.sub"), shortcut: "Ctrl M", disabled: nothing, onSelect: openMini },
    { id: "fs", icon: "m-fs", label: t("lm.fs"), sub: t("lm.fs.sub"), shortcut: "F11", disabled: nothing, onSelect: openFullScreen },
    { id: "amb", icon: "clock", label: t("lm.amb"), sub: t("lm.amb.sub"), shortcut: "Shift F11", disabled: nothing, onSelect: () => openAmbient() },
    { kind: "separator", id: "s" },
    { id: "last", label: t("lm.artLast"), checked: lmArtLast, onSelect: () => setPrefs({ lmArtLast: !lmArtLast }) },
  ];
  return (
    <>
      <IconButton
        icon="modes"
        label={t("lm.modes")}
        size="md"
        aria-haspopup="menu"
        aria-expanded={!!menu.state}
        onClick={(e) => !menu.state && menu.openFromButton(e.currentTarget, "end")}
      />
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("lm.modes")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
}

/** One of the two times. It always has the room of the whole length, so passing time never moves the bar. */
function Time({ text, room }: { text: string; room: string }) {
  return (
    <>
      <span className="pb-time-room" aria-hidden>
        {room}
      </span>
      <span>{text}</span>
    </>
  );
}

export function PlayBar({ queueOpen, onToggleQueue }: Props) {
  const prefs = usePrefs();
  const volumeRef = useVolumeWheel();
  const live = usePlayer();

  const [showRemaining, setShowRemaining] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const outputRef = useRef<HTMLButtonElement>(null);
  const closePicker = useCallback(() => setPickerOpen(false), []);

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
  const seek = useSeek(durMs, !!useFullScreen().amb);
  const { posMs } = seek;
  const playing = live.state === "playing";
  const nothing = !track;
  const quality = track?.format;
  const last = prefs.lmArtLast ? prefs.lmLast : "fs";
  const artMode = last === "mini" ? { label: t("lm.mini"), keys: "Ctrl M" } : last === "amb" ? { label: t("lm.amb"), keys: "Shift F11" } : { label: t("lm.artFs"), keys: "F11" };
  const outputLabel = t(quality ? "pb.outputLabelQ" : "pb.outputLabel", { name: live.outputLost ? t("pb.outputDisconnected") : (live.output?.name ?? t("pb.systemDefault")), quality: quality ?? "" });
  const length = nothing ? "" : formatTime(durMs / 1000);

  // "No output" takes its room from the seek bar, never from Now playing: the play button stays where it is
  const barRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const b = outputRef.current;
    const room = live.outputLost && b ? b.getBoundingClientRect().width - b.offsetHeight : 0;
    barRef.current?.style.setProperty("--lost-room", `${room}px`);
  }, [live.outputLost]);

  return (
    <footer ref={barRef} className="playbar" aria-label={t("pb.region")}>
      <div className="pb-now">
        <button
          type="button"
          className="pb-art"
          disabled={nothing}
          aria-label={artMode.label}
          title={`${artMode.label} (${artMode.keys})`}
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
          <span className="t-tech pb-time">
            <Time text={nothing ? "" : formatTime(posMs / 1000)} room={length} />
          </span>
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
            title={t(showRemaining ? "pb.showingRemaining" : "pb.showingLength")}
            onClick={() => setShowRemaining(!showRemaining)}
          >
            <Time text={nothing ? "" : showRemaining ? `−${formatTime((durMs - posMs) / 1000)}` : length} room={length && `−${length}`} />
          </button>
        </div>
      </div>

      <div className="pb-right">
        <button
          ref={outputRef}
          type="button"
          className="pb-output"
          data-lost={live.outputLost || undefined}
          aria-haspopup="menu"
          aria-expanded={pickerOpen}
          aria-label={outputLabel}
          title={outputLabel}
          onClick={() => player.available && setPickerOpen(!pickerOpen)}
        >
          <Icon name={live.outputLost ? "warn" : "speaker"} size="md" />
          {live.outputLost ? <span className="t-body-strong">{t("pb.noOutput")}</span> : null}
        </button>
        {pickerOpen ? <OutputPicker opener={outputRef} onClose={closePicker} /> : null}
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
        <ModesButton nothing={nothing} />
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
