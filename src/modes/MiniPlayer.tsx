// XC-MiniPlayer · mini card (PB-04), rendered in the mini window (?mini): artwork 216 with the controls on hover or
// keyboard focus (always on top · full screen · show main window · close; previous · play 52 · next), then title,
// artist, seek and "state · elapsed · remaining". Follows the theme (D-07). Drag anywhere that is not a control.
// Keys: Space, Ctrl ← → (playback shortcuts), Ctrl M shows the main window.
import { useEffect } from "react";
import { t } from "../i18n";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { formatTime } from "../mock/library";
import { player, usePlayer, usePosition } from "../library/player";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { installPlaybackShortcuts } from "../shell/shortcuts";
import "./mini.css";

const win = () => import("@tauri-apps/api/window").then((m) => m.getCurrentWindow());

async function showMain() {
  const { Window } = await import("@tauri-apps/api/window");
  const main = await Window.getByLabel("main");
  if (!main) return;
  await main.unminimize();
  await main.show();
  await main.setFocus();
}

export function MiniPlayer() {
  const live = usePlayer();
  const pos = usePosition();
  const prefs = usePrefs();
  const track = live.track;
  const artId = artIdOf(track);
  const playing = live.state === "playing";
  const durMs = live.durationMs || (track?.durationSec ?? 0) * 1000;

  useEffect(() => installPlaybackShortcuts(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        void showMain();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // always on top follows the setting (also when changed from the other window)
  useEffect(() => {
    void win().then((w) => w.setAlwaysOnTop(prefs.miniTop));
  }, [prefs.miniTop]);

  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, [role='slider']")) return;
    void win().then((w) => w.startDragging());
  };
  const fullScreen = async () => {
    const { emitTo } = await import("@tauri-apps/api/event");
    await emitTo("main", "mini-full-screen");
    await (await win()).close();
  };

  return (
    <main className="mini" aria-label={t("mini.region")} onPointerDown={drag}>
      <div className="mini-art">
        {track && artId ? <AlbumArtLive id={artId} px={600} title={track.album ?? track.title} /> : <CoverPlaceholder />}
        <div className="mini-over">
          <div className="mini-tools">
            <IconButton icon="pin" label={t("mini.onTop")} size="sm" pressed={prefs.miniTop} onClick={() => setPrefs({ miniTop: !prefs.miniTop })} />
            <IconButton icon="m-fs" label={t("lm.fs")} shortcut="F11" size="sm" disabled={!track} onClick={() => void fullScreen()} />
            <IconButton icon="restore" label={t("mini.restore")} shortcut="Ctrl M" size="sm" onClick={() => void showMain()} />
            <IconButton icon="close" label={t("mini.close")} size="sm" onClick={() => void win().then((w) => w.close())} />
          </div>
          {/* transport never mirrors (README § RTL) */}
          <div className="mini-transport" dir="ltr">
            <IconButton icon="prev" label={t("pb.previous")} shortcut="Ctrl ←" size="md" className="mini-btn" disabled={!track} onClick={() => void player.previous()} />
            <IconButton icon={playing ? "pause" : "play"} label={t(playing ? "pb.pause" : "pb.play")} shortcut="Space" size="lg" look="solid-round" className="mini-play" disabled={!track} onClick={() => void player.toggle()} />
            <IconButton icon="next" label={t("pb.next")} shortcut="Ctrl →" size="md" className="mini-btn" disabled={!track} onClick={() => void player.next()} />
          </div>
        </div>
      </div>
      <div className="mini-text" aria-live="polite">
        {track ? (
          <>
            <span className="t-heading mini-ellipsis" dir="auto" title={track.title}>{track.title}</span>
            {track.artist ? <span className="t-meta mini-muted mini-ellipsis" dir="auto" title={track.artist}>{track.artist}</span> : null}
          </>
        ) : (
          <span className="t-meta mini-muted">{t("pb.nothing")}</span>
        )}
      </div>
      <div className="mini-seek" dir="ltr">
        <Slider
          label={t("pb.seek")}
          value={durMs ? Math.min(1, pos / durMs) : 0}
          onChange={(v) => track && void player.seek(v * durMs)}
          step={durMs ? 5000 / durMs : 0.01}
          valueText={(v) => t("pb.seekValue", { pos: formatTime((v * durMs) / 1000), dur: formatTime(durMs / 1000) })}
        />
        <div className="t-meta mini-foot">
          {track ? (
            <>
              <span className="mini-state" data-playing={playing || undefined}>
                <Icon name={playing ? "play" : "pause"} size="xs" />
                {t(playing ? "np.playing" : "np.paused")}
              </span>
              <span className="mini-spacer" />
              <span className="t-tech mini-muted">
                {formatTime(pos / 1000)} · −{formatTime((durMs - pos) / 1000)}
              </span>
            </>
          ) : null}
        </div>
      </div>
    </main>
  );
}
