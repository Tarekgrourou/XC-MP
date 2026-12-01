// XC-PlayBar: now playing · transport + seek (center column 480 / 400) · output · queue · volume.
// Mock state only; the Rust engine drives this in Stage 4. On restore playback is paused.
// Listening modes (mini / full screen) are left out until approved (CLAUDE.md § v1 scope).
import { useState } from "react";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { NOW_PLAYING, OUTPUT_DEVICE, formatLabel, formatTime } from "../mock/library";

type Repeat = "off" | "all" | "one";
const NEXT_REPEAT: Record<Repeat, Repeat> = { off: "all", all: "one", one: "off" };

interface Props {
  queueOpen: boolean;
  onToggleQueue: () => void;
}

export function PlayBar({ queueOpen, onToggleQueue }: Props) {
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0.38);
  const [vol, setVol] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("off");
  const [fav, setFav] = useState(true);
  const [showRemaining, setShowRemaining] = useState(true);
  const dur = NOW_PLAYING.durationSec;
  const elapsed = pos * dur;
  const quality = formatLabel(NOW_PLAYING.format);

  return (
    <footer className="playbar" aria-label="Playback">
      <div className="pb-now">
        <span className="art-ph art-ph-sm" aria-hidden>
          <Icon name="disc" size="lg" />
        </span>
        <div className="pb-now-text" aria-live="polite">
          <span className="t-body-strong pb-title meta" dir="auto">{NOW_PLAYING.title}</span>
          <span className="t-meta pb-artist meta" dir="auto">{NOW_PLAYING.artist}</span>
        </div>
        <IconButton
          icon={fav ? "heartf" : "heart"}
          label="Favorite"
          size="sm"
          className={fav ? "fav-on" : "fav-off"}
          aria-pressed={fav}
          onClick={() => setFav(!fav)}
        />
      </div>

      {/* Transport, seek and times never mirror (README § RTL). */}
      <div className="pb-center" dir="ltr">
        <div className="pb-transport">
          <IconButton icon="shuffle" label="Shuffle" shortcut="S" size="md" pressed={shuffle} onClick={() => setShuffle(!shuffle)} />
          <IconButton icon="prev" label="Previous" shortcut="Ctrl ←" size="md" />
          <IconButton
            icon={playing ? "pause" : "play"}
            label={playing ? "Pause" : "Play"}
            shortcut="Space"
            size="lg"
            look="solid-round"
            onClick={() => setPlaying(!playing)}
          />
          <IconButton icon="next" label="Next" shortcut="Ctrl →" size="md" />
          <IconButton
            icon="repeat"
            label={`Repeat: ${repeat}`}
            shortcut="R"
            size="md"
            pressed={repeat !== "off"}
            className={repeat === "one" ? "repeat-one" : undefined}
            onClick={() => setRepeat(NEXT_REPEAT[repeat])}
          />
        </div>
        <div className="pb-seek">
          <span className="t-tech pb-time">{formatTime(elapsed)}</span>
          <Slider
            className="pb-seek-slider"
            label="Seek"
            value={pos}
            onChange={setPos}
            step={5 / dur}
            valueText={(v) => `${formatTime(v * dur)} of ${formatTime(dur)}`}
          />
          <button
            type="button"
            className="t-tech pb-time pb-time-end"
            aria-label={showRemaining ? "Showing time remaining · click for track length" : "Showing track length · click for time remaining"}
            onClick={() => setShowRemaining(!showRemaining)}
          >
            {showRemaining ? `−${formatTime(dur - elapsed)}` : formatTime(dur)}
          </button>
        </div>
      </div>

      <div className="pb-right">
        <button type="button" className="pb-output" aria-label={`Audio output: ${OUTPUT_DEVICE}${quality ? `, ${quality}` : ""}`}>
          <Icon name="speaker" size="md" />
          <span className="pb-output-text">
            <span className="t-meta pb-output-device">{OUTPUT_DEVICE}</span>
            {quality ? <span className="t-tech pb-output-quality" dir="ltr">{quality}</span> : null}
          </span>
          <Icon name="down" size="xs" />
        </button>
        <IconButton icon="queue" label="Queue" size="md" mirror pressed={queueOpen} onClick={onToggleQueue} />
        <div className="pb-volume" dir="ltr">
          <IconButton
            icon={muted || vol === 0 ? "mute" : "vol"}
            label={muted ? "Unmute" : "Mute"}
            shortcut="M"
            size="md"
            onClick={() => setMuted(!muted)}
          />
          <Slider
            className="pb-vol-slider"
            label="Volume"
            value={muted ? 0 : vol}
            onChange={(v) => {
              setMuted(false);
              setVol(v);
            }}
            step={0.05}
            valueText={(v) => `${Math.round(v * 100)} %`}
          />
        </div>
      </div>
    </footer>
  );
}
