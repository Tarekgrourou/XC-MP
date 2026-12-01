// XC-PlayBar: now playing · transport + seek (center column 480 / 400) · output · queue · volume.
// Driven by the Rust engine (src/library/player.ts). The browser preview has no engine and shows mock data.
// Listening modes (mini / full screen) are left out until approved (CLAUDE.md § v1 scope).
import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { NOW_PLAYING, OUTPUT_DEVICE, formatLabel, formatTime } from "../mock/library";
import { player, usePlayer, usePosition, type OutputDevice, type RepeatMode } from "../library/player";
import { setPrefs, usePrefs } from "../prefs/prefs";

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
    <div ref={ref} className="pb-menu" role="menu" aria-label="Audio output">
      <button type="button" role="menuitemradio" aria-checked={current === null} className="pb-menu-item t-body" onClick={() => choose(null)}>
        <Icon name="speaker" size="sm" />
        System default
      </button>
      {devices === null ? <p className="t-meta pb-menu-note">Looking for devices…</p> : null}
      {devices?.map((d) => (
        <button key={d.id} type="button" role="menuitemradio" aria-checked={current === d.id} className="pb-menu-item t-body" onClick={() => choose(d.id)}>
          <Icon name={current === d.id ? "check" : "speaker"} size="sm" />
          <span dir="auto">{d.name}</span>
        </button>
      ))}
    </div>
  );
}

export function PlayBar({ queueOpen, onToggleQueue }: Props) {
  const prefs = usePrefs();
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
  const durMs = real ? live.durationMs || (track?.durationSec ?? 0) * 1000 : NOW_PLAYING.durationSec * 1000;
  const posMs = dragPos !== null ? dragPos * durMs : real ? livePos : mockPos * durMs;
  const playing = real ? live.state === "playing" : mockPlaying;
  const shuffle = real ? live.shuffle : mockShuffle;
  const repeat = real ? live.repeat : mockRepeat;
  const nothing = real && !track;
  const outputName = real ? live.output?.name : OUTPUT_DEVICE;
  const quality = track?.format;

  return (
    <footer className="playbar" aria-label="Playback">
      <div className="pb-now">
        <span className="art-ph art-ph-sm" aria-hidden>
          <Icon name="disc" size="lg" />
        </span>
        <div className="pb-now-text" aria-live="polite">
          {track ? (
            <>
              <span className="t-body-strong pb-title meta" dir="auto">{track.title}</span>
              {track.artist ? <span className="t-meta pb-artist meta" dir="auto">{track.artist}</span> : null}
            </>
          ) : (
            <span className="t-meta pb-artist">Nothing playing</span>
          )}
        </div>
        {track ? (
          <IconButton
            icon={track.favorite ? "heartf" : "heart"}
            label="Favorite"
            size="sm"
            className={track.favorite ? "fav-on" : "fav-off"}
            aria-pressed={track.favorite}
          />
        ) : null}
      </div>

      {/* Transport, seek and times never mirror (README § RTL). */}
      <div className="pb-center" dir="ltr">
        <div className="pb-transport">
          <IconButton icon="shuffle" label="Shuffle" shortcut="S" size="md" pressed={shuffle} onClick={() => (real ? void player.setShuffle(!shuffle) : setMockShuffle(!shuffle))} />
          <IconButton icon="prev" label="Previous" shortcut="Ctrl ←" size="md" disabled={nothing} onClick={() => real && void player.previous()} />
          <IconButton
            icon={playing ? "pause" : "play"}
            label={playing ? "Pause" : "Play"}
            shortcut="Space"
            size="lg"
            look="solid-round"
            disabled={nothing}
            onClick={() => (real ? void player.toggle() : setMockPlaying(!mockPlaying))}
          />
          <IconButton icon="next" label="Next" shortcut="Ctrl →" size="md" disabled={nothing} onClick={() => real && void player.next()} />
          <IconButton
            icon="repeat"
            label={`Repeat: ${repeat}`}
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
            label="Seek"
            value={durMs ? Math.min(1, posMs / durMs) : 0}
            onChange={(v) => {
              if (!real) return setMockPos(v);
              // follow the pointer; the engine gets the latest value (stale ones are dropped there)
              setDragPos(v);
              void player.seek(v * durMs).then(() => setDragPos(null));
            }}
            step={durMs ? 5000 / durMs : 0.01}
            valueText={(v) => `${formatTime((v * durMs) / 1000)} of ${formatTime(durMs / 1000)}`}
          />
          <button
            type="button"
            className="t-tech pb-time pb-time-end"
            aria-label={showRemaining ? "Showing time remaining · click for track length" : "Showing track length · click for time remaining"}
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
            aria-label={`Audio output: ${real && live.outputLost ? "disconnected" : outputName ?? "System default"}${quality ? `, ${quality}` : ""}`}
            onClick={() => real && setMenuOpen(!menuOpen)}
          >
            <Icon name={real && live.outputLost ? "warn" : "speaker"} size="md" />
            <span className="pb-output-text">
              <span className="t-meta pb-output-device" dir="auto">{real && live.outputLost ? "No output" : outputName ?? "System default"}</span>
              {quality ? <span className="t-tech pb-output-quality" dir="ltr">{quality}</span> : null}
            </span>
            <Icon name="down" size="xs" />
          </button>
          {menuOpen ? <OutputMenu current={prefs.outputId} onClose={() => setMenuOpen(false)} /> : null}
        </div>
        <IconButton icon="queue" label="Queue" size="md" mirror pressed={queueOpen} onClick={onToggleQueue} />
        <div className="pb-volume" dir="ltr">
          <IconButton
            icon={prefs.muted || prefs.volume === 0 ? "mute" : "vol"}
            label={prefs.muted ? "Unmute" : "Mute"}
            shortcut="M"
            size="md"
            onClick={() => setPrefs({ muted: !prefs.muted })}
          />
          <Slider
            className="pb-vol-slider"
            label="Volume"
            value={prefs.muted ? 0 : prefs.volume}
            onChange={(v) => setPrefs({ muted: false, volume: v })}
            step={0.05}
            valueText={(v) => `${Math.round(v * 100)} %`}
          />
        </div>
      </div>
    </footer>
  );
}
