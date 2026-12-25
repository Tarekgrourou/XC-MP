// 1.2 CR-20 · M3 Controls menu: the tray's right-click popup, rendered in its own borderless window (?tray, made
// hidden at start by Rust: desktop.rs). Rust places the window toward the screen from the tray icon and tells this
// page where to draw the menu (and the sleep submenu) inside it; the transparent margin around the panels holds
// their shadow. A small player on top (cover · title · ♥ · seek · transport · app volume), three rows below.
// Playback clicks keep it open; going somewhere (cover, Up next, Show XC-MP, Quit) closes it, as do Esc and focus
// loss (Rust). Nothing is rendered while it is closed, so a hidden menu costs nothing during playback.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { t } from "../i18n";
import { formatClock } from "../i18n/format";
import { Icon } from "../ui/Icon";
import { IconButton, Slider } from "../ui/controls";
import { FavoriteButton } from "../ui/Favorite";
import { AlbumArtLive, CoverPlaceholder } from "../pages/albums/AlbumArt";
import { artIdOf } from "../library/albums";
import { formatTime } from "../mock/library";
import { player, usePlayer, useQueue, type RepeatMode } from "../library/player";
import { useSeek } from "../library/use-seek";
import { setPrefs, usePrefs } from "../prefs/prefs";
import { setFavorites } from "../library/collections";
import "./tray-menu.css";

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) => import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

interface Layout {
  menuX: number;
  menuY: number;
  subX: number;
  subY: number;
  subLeft: boolean;
  edge: "bottom" | "top" | "left" | "right";
}
interface SleepView {
  mode: "off" | "time" | "track" | "album" | "queue";
  len: number;
  leftSec: number;
  fade: boolean;
  defaultLen: number;
}

/** Sleep presets in the menu (Settings keeps its own longer list). */
const PRESETS = [15, 30, 45, 60];
const ADD_MIN = 15;
/** CSS px around the panels for their shadow (desktop.rs MENU_MARGIN). */
const MARGIN = "var(--space-800)";
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "all", all: "one", one: "off" };
const OFF: SleepView = { mode: "off", len: 0, leftSec: 0, fade: true, defaultLen: 30 };

const close = () => void invoke("tray_menu_hide").catch(() => {});
const showApp = (page?: "now" | "queue") => void invoke("tray_menu_show_app", { page: page ?? null }).catch(() => {});

export function TrayMenu() {
  const [open, setOpen] = useState(!isTauri); // the browser preview shows it at once
  const [layout, setLayout] = useState<Layout | null>(null);
  const [sleep, setSleep] = useState<{ v: SleepView; at: number }>({ v: OFF, at: 0 });
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    document.documentElement.dataset.tray = "";
    if (!isTauri) return;
    const offs: (() => void)[] = [];
    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      offs.push(
        await listen<{ keyboard: boolean; layout: Layout | null; sleep: SleepView }>("tray-menu-open", (e) => {
          if (e.payload.layout) setLayout(e.payload.layout);
          setSleep({ v: e.payload.sleep, at: performance.now() });
          setOpen(true);
          setKeyboard(e.payload.keyboard ? performance.now() : 0);
        }),
        await listen("tray-menu-closed", () => setOpen(false)),
        await listen<SleepView>("sleep-changed", (e) => setSleep({ v: e.payload, at: performance.now() })),
      );
    });
    void invoke<SleepView>("sleep_state").then((v) => setSleep({ v, at: performance.now() })).catch(() => {});
    return () => offs.forEach((o) => o());
  }, []);

  if (!open) return null;
  return <Panels layout={layout} setLayout={setLayout} sleep={sleep.v} sleepAt={sleep.at} keyboard={keyboard} />;
}

function Panels({ layout, setLayout, sleep, sleepAt, keyboard }: { layout: Layout | null; setLayout: (l: Layout) => void; sleep: SleepView; sleepAt: number; keyboard: number }) {
  const live = usePlayer();
  const q = useQueue();
  const prefs = usePrefs();
  const [sub, setSub] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const track = live.track;
  const playing = live.state === "playing";
  const cantPlay = !!track && (track.missing || track.unsupported || track.offline);

  // the window follows the menu's size (Rust re-places it)
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !isTauri) return;
    const send = () => {
      const r = el.getBoundingClientRect();
      void invoke<Layout | null>("tray_menu_size", { width: r.width, height: r.height }).then((l) => l && setLayout(l)).catch(() => {});
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    return () => ro.disconnect();
  }, [setLayout]);

  // the submenu beside the menu: Rust widens the window toward the side with room
  useLayoutEffect(() => {
    if (!isTauri) return;
    const r = subRef.current?.getBoundingClientRect();
    void invoke<Layout | null>("tray_menu_sub", { open: sub, width: r?.width ?? 0, height: r?.height ?? 0 }).then((l) => l && setLayout(l)).catch(() => {});
  }, [sub, setLayout, sleep.mode]);

  // opened from the keyboard (Win + B, Shift + F10): Play has focus; with the mouse, nothing has
  useEffect(() => {
    if (keyboard) document.querySelector<HTMLElement>(".trm-play")?.focus();
    else (document.activeElement as HTMLElement | null)?.blur?.();
  }, [keyboard]);

  // countdown between Rust updates
  const [, tick] = useState(0);
  useEffect(() => {
    if (sleep.mode !== "time") return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [sleep.mode]);
  const leftSec = sleep.mode === "time" ? Math.max(0, sleep.leftSec - Math.floor((performance.now() - sleepAt) / 1000)) : 0;
  const leftMin = Math.ceil(leftSec / 60);

  const volume = prefs.muted ? 0 : prefs.volume;
  const setVolume = (v: number, muted = false) => {
    const vol = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
    setPrefs({ volume: vol, muted });
    void player.setVolume(vol, muted).catch(() => {});
  };

  const next = q?.upNext[0] ?? q?.contextUpcoming[0] ?? null;
  const last = q?.history[0] ?? null;
  // the queue ended: the same list again; an empty queue: the last track played
  const resume = () => (live.canPlay ? void player.toggle() : last ? void player.playIds([last.id], 0, last.album ?? last.title).catch(() => {}) : undefined);

  const sleepValue =
    sleep.mode === "time"
      ? t("tray.sleepLeft", { n: leftMin })
      : sleep.mode === "track"
        ? t("tray.endTrack")
        : sleep.mode === "album"
          ? t("tray.endAlbum")
          : sleep.mode === "queue"
            ? t("tray.endQueue")
            : null;

  // keyboard map (E8 screen 6)
  const onKeyCapture = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const inSub = !!target.closest(".trm-sub");
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (sub) {
        setSub(false);
        document.querySelector<HTMLElement>("[data-trm-sleep]")?.focus();
      } else close();
      return;
    }
    if (e.key === " " && !e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      if (track) void player.toggle();
      else resume();
      return;
    }
    if (e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      e.stopPropagation();
      void (e.key === "ArrowLeft" ? player.previous() : player.next());
      return;
    }
    if (e.key.toLowerCase() === "l" && !e.ctrlKey && !e.altKey && track && track.id >= 0) {
      e.preventDefault();
      void setFavorites("track", [track.id], !track.favorite);
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation(); // sliders keep ← → only
      moveRow(e.key === "ArrowDown" ? 1 : -1, inSub ? ".trm-sub" : ".trm-menu");
      return;
    }
    const rtl = document.documentElement.dir === "rtl";
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    if (target.closest(".trm-transport") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      // the transport never mirrors (README § RTL): ← is always toward Previous
      e.preventDefault();
      const btns = [...document.querySelectorAll<HTMLElement>(".trm-transport button:not(:disabled)")];
      const i = btns.indexOf(target.closest("button")!);
      btns[Math.max(0, Math.min(btns.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]?.focus();
      return;
    }
    if (target.hasAttribute("data-trm-sleep") && e.key === fwd) {
      e.preventDefault();
      setSub(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(".trm-sub [role^='menuitem']")?.focus());
      return;
    }
    if (inSub && e.key === back) {
      e.preventDefault();
      setSub(false);
      document.querySelector<HTMLElement>("[data-trm-sleep]")?.focus();
    }
  };

  const at = (x: number | undefined, y: number | undefined) => (x === undefined ? { insetInlineStart: MARGIN, insetBlockStart: MARGIN } : { left: x, top: y });
  const setTimer = (mode: SleepView["mode"], min?: number) => void invoke("sleep_set", { mode, min: min ?? null }).catch(() => {});

  return (
    <div
      className="trm-root"
      onKeyDownCapture={onKeyCapture}
      onWheel={(e) => {
        // the wheel anywhere on the menu: app volume ±5 %
        if (e.deltaY === 0) return;
        setVolume(volume + (e.deltaY < 0 ? 0.05 : -0.05));
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={menuRef} className="trm-panel trm-menu" role="menu" aria-label={t("tray.region")} style={at(layout?.menuX, layout?.menuY)}>
        {/* header: cover · title · artist · album · ♥ */}
        <div className="trm-head" data-row>
          <button type="button" className="trm-cover" aria-label={t("tray.openNow")} tabIndex={-1} onClick={() => showApp("now")}>
            {track && artIdOf(track) ? <AlbumArtLive id={artIdOf(track)!} px={256} title={track.album ?? track.title} /> : track ? <CoverPlaceholder title={track.album ?? track.title} /> : (
              <span className="xc-art trm-nothing-art" aria-hidden>
                <Icon name="disc" size="xl" />
              </span>
            )}
          </button>
          <div className="trm-text">
            {track ? (
              <>
                <span className="t-body-strong trm-title" dir="auto" title={track.title}>{track.title}</span>
                {cantPlay ? (
                  <span className="t-meta trm-sub-line trm-warn">{track.missing ? t("missing.fileNotFound") : track.offline ? t("row.offline") : t("row.cantPlay")}</span>
                ) : (
                  <span className="t-meta trm-sub-line" dir="auto">{[track.artist, track.album].filter(Boolean).join(" · ")}</span>
                )}
              </>
            ) : (
              <>
                <span className="t-body-strong trm-title">{t("pb.nothing")}</span>
                {last ? <span className="t-meta trm-sub-line" dir="auto">{t("tray.playResumes", { title: [last.title, last.artist].filter(Boolean).join(" · ") })}</span> : null}
              </>
            )}
          </div>
          {track && track.id >= 0 ? <FavoriteButton kind="track" id={track.id} on={track.favorite} name={track.title} size="sm" className="trm-love" /> : null}
        </div>
        <Progress />
        {/* transport: never mirrors */}
        <div className="trm-transport" dir="ltr" data-row>
          <IconButton icon="shuffle" label={t("pb.shuffle")} size="md" pressed={live.shuffle} disabled={!track} onClick={() => void player.setShuffle(!live.shuffle)} />
          <IconButton icon="prev" label={t("pb.previous")} shortcut="Ctrl ←" size="md" disabled={!track} onClick={() => void player.previous()} />
          <IconButton
            icon={playing ? "pause" : "play"}
            label={t(playing ? "pb.pause" : "pb.play")}
            size="lg"
            look="solid-round"
            className="trm-play"
            disabled={!track && !last}
            onClick={() => (track ? void player.toggle() : resume())}
          />
          <IconButton icon="next" label={t("pb.next")} shortcut="Ctrl →" size="md" disabled={!track} onClick={() => void player.next()} />
          <IconButton
            icon={live.repeat === "one" ? "repeat-one" : "repeat"}
            label={t(`pb.repeat.${live.repeat}`)}
            size="md"
            pressed={live.repeat !== "off"}
            disabled={!track}
            onClick={() => void player.setRepeat(NEXT_REPEAT[live.repeat])}
          />
        </div>
        {/* app volume */}
        <div className="trm-volume" dir="ltr" data-row>
          <IconButton
            icon={prefs.muted || prefs.volume === 0 ? "mute" : prefs.volume < 0.5 ? "vol-low" : "vol"}
            label={t(prefs.muted ? "pb.unmute" : "pb.mute")}
            size="sm"
            pressed={prefs.muted || undefined}
            onClick={() => setVolume(prefs.volume, !prefs.muted)}
          />
          <Slider label={t("pb.volume")} value={volume} onChange={(v) => setVolume(v)} step={0.05} valueText={(v) => `${Math.round(v * 100)}`} className="trm-slider" />
          <span className="t-tech trm-vol-value">{prefs.muted ? t("tray.muted") : Math.round(prefs.volume * 100)}</span>
        </div>
        <div className="trm-sep" role="separator" />
        {track || !last ? (
          <MenuRow icon="queue" label={t("tray.upNext")} value={next?.title} disabled={!next} onClick={() => showApp("queue")} />
        ) : (
          <MenuRow icon="queue" label={t("tray.resumeQueue")} onClick={resume} />
        )}
        <MenuRow
          icon="sleep"
          label={t("set.grp.sleep")}
          value={sleepValue ?? undefined}
          chevron
          expanded={sub}
          sleepRow
          onClick={() => setSub(!sub)}
        />
        <MenuRow icon="miniwin" label={t("tray.show")} onClick={() => showApp()} />
        <div className="trm-sep" role="separator" />
        <MenuRow icon="power" label={t("tray.quit")} onClick={() => void invoke("tray_menu_quit").catch(() => {})} />
      </div>

      {sub ? (
        <div ref={subRef} className="trm-panel trm-sub" role="menu" aria-label={t("set.grp.sleep")} style={layout && isTauri ? { left: layout.subX, top: layout.subY } : { insetInlineStart: `calc(${MARGIN} + var(--tray-menu-w) + var(--space-200))`, insetBlockStart: MARGIN }}>
          {sleep.mode === "time" ? (
            <>
              <div className="trm-timer">
                <span className="trm-timer-mark" aria-hidden>
                  <Icon name="sleep" size="md" />
                </span>
                <span className="trm-timer-text">
                  <span className="t-body-strong">{t("tray.sleepLeft", { n: leftMin })}</span>
                  <span className="t-meta trm-muted">
                    {[t("tray.stopsAt", { time: formatClock(Date.now() + leftSec * 1000) }), sleep.fade ? t("tray.fades", { n: 10 }) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </div>
              <MenuRow icon="plus" label={t("tray.addMin", { n: ADD_MIN })} onClick={() => void invoke("sleep_add", { min: ADD_MIN }).catch(() => {})} />
              <MenuRow icon="close" label={t("tray.cancel")} onClick={() => setTimer("off")} />
              <div className="trm-sep" role="separator" />
            </>
          ) : null}
          <Radio label={t("tray.sleepOff")} on={sleep.mode === "off"} onClick={() => setTimer("off")} />
          {PRESETS.map((m) => (
            <Radio
              key={m}
              label={[m === 60 ? t("tray.hour") : t("set.sleep.min", { n: m }), m === sleep.defaultLen ? t("tray.sleepDefault") : null].filter(Boolean).join(" · ")}
              on={sleep.mode === "time" && sleep.len === m}
              onClick={() => setTimer("time", m)}
            />
          ))}
          <div className="trm-sep" role="separator" />
          <Radio label={t("tray.endTrack")} on={sleep.mode === "track"} disabled={!track} onClick={() => setTimer("track")} />
          <Radio label={t("tray.endAlbum")} on={sleep.mode === "album"} disabled={!track} onClick={() => setTimer("album")} />
          <Radio label={t("tray.endQueue")} on={sleep.mode === "queue"} disabled={!track} onClick={() => setTimer("queue")} />
        </div>
      ) : null}
    </div>
  );
}

/** Elapsed · seek bar · −remaining (the only part that ticks while playing). */
function Progress() {
  const live = usePlayer();
  const track = live.track;
  const durMs = live.durationMs || (track?.durationSec ?? 0) * 1000;
  const seek = useSeek(durMs);
  const pos = seek.posMs;
  const cantPlay = !!track && (track.missing || track.unsupported || track.offline);
  return (
    <div className="trm-progress" dir="ltr" data-row data-paused={live.state !== "playing" || undefined} data-warn={cantPlay || undefined} ref={seek.barRef}>
      <span className="t-tech trm-time">{formatTime(pos / 1000)}</span>
      <Slider
        label={t("pb.seek")}
        {...seek.slider}
        valueText={(v) => t("pb.seekValue", { pos: formatTime((v * durMs) / 1000), dur: formatTime(durMs / 1000) })}
        className="trm-slider"
      />
      <span className="t-tech trm-time">−{formatTime(Math.max(0, durMs - pos) / 1000)}</span>
    </div>
  );
}

function MenuRow({
  icon,
  label,
  value,
  chevron,
  expanded,
  sleepRow,
  disabled,
  onClick,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  value?: string;
  chevron?: boolean;
  expanded?: boolean;
  sleepRow?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className="trm-row"
      data-row
      data-trm-sleep={sleepRow ? "" : undefined}
      aria-haspopup={chevron ? "menu" : undefined}
      aria-expanded={chevron ? expanded : undefined}
      data-open={expanded || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size="md" />
      <span className="t-body trm-row-label">{label}</span>
      {value ? (
        <span className="t-meta trm-row-value" dir="auto">
          {value}
        </span>
      ) : null}
      {chevron ? <Icon name="chev" size="sm" className="mirror trm-chev" /> : null}
    </button>
  );
}

function Radio({ label, on, disabled, onClick }: { label: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={on} className="trm-row trm-radio" data-row disabled={disabled} onClick={onClick}>
      <span className="trm-dot" aria-hidden />
      <span className="t-body trm-row-label">{label}</span>
    </button>
  );
}

/** ↑ ↓ between rows: the first control of each row (the transport row lands on Play). */
function moveRow(dir: 1 | -1, scope: string) {
  const root = document.querySelector<HTMLElement>(scope);
  if (!root) return;
  const rows = [...root.querySelectorAll<HTMLElement>("[data-row]")];
  const target = (row: HTMLElement): HTMLElement | null =>
    row.matches("button:not(:disabled)")
      ? row
      : row.classList.contains("trm-transport")
        ? row.querySelector<HTMLElement>(".trm-play:not(:disabled)") ?? row.querySelector<HTMLElement>("button:not(:disabled)")
        : row.querySelector<HTMLElement>("button:not(:disabled):not([tabindex='-1']), [role='slider']");
  const cur = rows.findIndex((r) => r.contains(document.activeElement));
  for (let i = cur + dir, n = 0; n < rows.length; i += dir, n++) {
    const j = (i + rows.length) % rows.length;
    const el = target(rows[j]);
    if (el) {
      el.focus();
      return;
    }
  }
}
