// XC-PlayBar: now playing · transport + seek (center column 480 / 400) · output · queue · volume.
// Driven by the Rust engine (src/library/player.ts). The browser preview has no engine and shows mock data.
// Listening modes (PB-06): the artwork opens the last mode used; the modes menu sits after the volume.
import { t } from "../i18n";
import { FavoriteButton } from "../ui/Favorite";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { NOW_PLAYING, OUTPUT_DEVICE, formatLabel, formatTime } from "../mock/library";
import { player, usePlayer, usePosition, type OutputDevice, type RepeatMode } from "../library/player";
import { getPrefs, setPrefs, usePrefs } from "../prefs/prefs";
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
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

/** PB-06 Listening modes: grouped menu (mini player, full screen, artwork behaviour). */
function ModesButton({ disabled }: { disabled: boolean }) {
  const prefs = usePrefs();
  const menu = useMenu();
  const entries: MenuEntry[] = [
    { kind: "heading", id: "h", label: t("lm.modes") },
    { id: "mini", icon: "miniwin", label: t("lm.mini"), sub: t("lm.mini.sub"), shortcut: "Ctrl M", disabled, onSelect: openMini },
    { id: "fs", icon: "m-fs", label: t("lm.fs"), sub: t("lm.fs.sub"), shortcut: "F11", disabled, onSelect: openFullScreen },
    { kind: "separator", id: "s" },
    { id: "last", label: t("lm.artLast"), checked: prefs.lmArtLast, onSelect: () => setPrefs({ lmArtLast: !prefs.lmArtLast }) },
  ];
  return (
    <>
      <IconButton
        icon="m-modes"
        label={t("lm.modes")}
        size="md"
        aria-haspopup="menu"
        aria-expanded={!!menu.state}
        onClick={(e) => menu.openFromButton(e.currentTarget, "end")}
      />
      {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={t("lm.modes")} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
    </>
  );
}

export function PlayBar({ queueOpen, onToggleQueue }: Props) {
  const prefs = usePrefs();
  const volumeRef = useVolumeWheel();
  const live = usePlayer();
  const livePos = usePosition();
  const real = player.available;

  // mock-only state (browser preview)
  const [mockPlaying, setMockPlaying] = useState(false);
  const [mockPos, setMockPos] = useState(0.38);
  const [mockShuffle, setMockShuffle] = useState(false);
  const [mockRepeat, setMockRepeat] = useState<RepeatMode>("off");
  const [showRemaining, setShowRemaining] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragPos, setDragPos] = useState<number | null>(null);

  // volume / mute from prefs → engine
  useEffect(() => {
    if (real) void player.setVolume(prefs.volume, prefs.muted);
  }, [real, prefs.volume, prefs.muted]);
  // saved output device → engine (once)
  useEffect(() => {
    if (real && prefs.outputId) void player.setOutput(prefs.outputId);
  }, [real]); // eslint-disable-line react-hooks/exhaustive-deps

  const track = real ? live.track : { id: 0, title: NOW_PLAYING.title, artist: NOW_PLAYING.artist, durationSec: NOW_PLAYING.durationSec, format: formatLabel(NOW_PLAYING.format), favorite: true, missing: false };
  const artId = artIdOf(track);
  const durMs = real ? live.durationMs || (track?.durationSec ?? 0) * 1000 : NOW_PLAYING.durationSec * 1000;
  const posMs = dragPos !== null ? dragPos * durMs : real ? livePos : mockPos * durMs;
  const playing = real ? live.state === "playing" : mockPlaying;
  const shuffle = real ? live.shuffle : mockShuffle;
  const repeat = real ? live.repeat : mockRepeat;
  const nothing = real && !track;
  const outputName = real ? live.output?.name : OUTPUT_DEVICE;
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
        {track && track.id >= 0 ? <FavoriteButton kind="track" id={track.id} on={track.favorite} name={track.title} size="sm" disabled={!real} /> : null}
      </div>

      {/* Transport, seek and times never mirror (README § RTL). */}
      <div className="pb-center" dir="ltr">
        <div className="pb-transport">
          <IconButton icon="shuffle" label={t("pb.shuffle")} shortcut="S" size="md" pressed={shuffle} onClick={() => (real ? void player.setShuffle(!shuffle) : setMockShuffle(!shuffle))} />
          <IconButton icon="prev" label={t("pb.previous")} shortcut="Ctrl ←" size="md" disabled={nothing} onClick={() => real && void player.previous()} />
          <IconButton
            icon={playing ? "pause" : "play"}
            label={t(playing ? "pb.pause" : "pb.play")}
            shortcut="Space"
            size="lg"
            look="solid-round"
            disabled={nothing}
            onClick={() => (real ? void player.toggle() : setMockPlaying(!mockPlaying))}
          />
          <IconButton icon="next" label={t("pb.next")} shortcut="Ctrl →" size="md" disabled={nothing} onClick={() => real && void player.next()} />
          <IconButton
            icon="repeat"
            label={t(`pb.repeat.${repeat}`)}
            shortcut="R"
            size="md"
            pressed={repeat !== "off"}
            className={repeat === "one" ? "repeat-one" : undefined}
            onClick={() => (real ? void player.setRepeat(NEXT_REPEAT[repeat]) : setMockRepeat(NEXT_REPEAT[repeat]))}
          />
        </div>
        <div className="pb-seek">
          <span className="t-tech pb-time">{nothing ? "" : formatTime(posMs / 1000)}</span>
          <Slider
            className="pb-seek-slider"
            label={t("pb.seek")}
            value={durMs ? Math.min(1, posMs / durMs) : 0}
            onChange={(v) => {
              if (!real) return setMockPos(v);
              // follow the pointer; the engine gets the latest value (stale ones are dropped there)
              setDragPos(v);
              void player.seek(v * durMs).then(() => setDragPos(null));
            }}
            step={durMs ? 5000 / durMs : 0.01}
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
            data-lost={(real && live.outputLost) || undefined}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t(quality ? "pb.outputLabelQ" : "pb.outputLabel", { name: real && live.outputLost ? t("pb.outputDisconnected") : (outputName ?? t("pb.systemDefault")), quality: quality ?? "" })}
            onClick={() => real && setMenuOpen(!menuOpen)}
          >
            <Icon name={real && live.outputLost ? "warn" : "speaker"} size="md" />
            <span className="pb-output-text">
              <span className="t-meta pb-output-device" dir="auto">{real && live.outputLost ? t("pb.noOutput") : (outputName ?? t("pb.systemDefault"))}</span>
              {quality ? <span className="t-tech pb-output-quality" dir="ltr">{quality}</span> : null}
            </span>
            <Icon name="down" size="xs" />
          </button>
          {menuOpen ? <OutputMenu current={prefs.outputId} onClose={() => setMenuOpen(false)} /> : null}
        </div>
        <IconButton icon="queue" label={t("pb.queue")} size="md" mirror pressed={queueOpen} onClick={onToggleQueue} />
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
        <ModesButton disabled={nothing} />
      </div>
    </footer>
  );
}

/** C1: the mouse wheel over the volume control changes the volume: 5 % a notch, 1 % with Shift; wheel up
    unmutes. Touchpads send small deltas: they add up to notches. Not on the seek bar. */
function useVolumeWheel() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let acc = 0;
    const NOTCH = 100; // px per wheel notch (Chromium on Windows)
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Shift turns a vertical wheel into a horizontal one in Chromium
      const d = e.deltaY || (e.shiftKey ? e.deltaX : 0);
      acc += e.deltaMode === 1 ? d * (NOTCH / 3) : e.deltaMode === 2 ? d * NOTCH : d;
      const notches = Math.trunc(acc / NOTCH);
      if (!notches) return;
      acc -= notches * NOTCH;
      const p = getPrefs();
      const up = notches < 0;
      if (p.muted && !up) return;
      const step = e.shiftKey ? 0.01 : 0.05;
      const volume = Math.round(Math.min(1, Math.max(0, p.volume - notches * step)) * 100) / 100;
      setPrefs({ volume, muted: false });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  return ref;
}
