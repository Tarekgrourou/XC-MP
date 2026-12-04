// Global playback shortcuts (registry XC-Transport / XC-Output): Space play/pause, Ctrl ← / → previous / next,
// M mute, S shuffle, R repeat. Ignored while typing, and when a focused control handles the key itself.
import { getPlayerState, player, type RepeatMode } from "../library/player";
import { getPrefs, setPrefs } from "../prefs/prefs";

const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: "all", all: "one", one: "off" };

export function installPlaybackShortcuts() {
  const onKey = (e: KeyboardEvent) => {
    if (!player.available || e.defaultPrevented || e.altKey || e.metaKey) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest("input, textarea, select, [contenteditable='true']")) return;
    if (e.key === " " && t?.closest("button, [role='slider']")) return;
    const run = (f: () => void) => {
      e.preventDefault();
      f();
    };
    if (e.key === " " && !e.ctrlKey) return run(() => void player.toggle());
    if (e.ctrlKey && e.key === "ArrowRight") return run(() => void player.next());
    if (e.ctrlKey && e.key === "ArrowLeft") return run(() => void player.previous());
    if (e.ctrlKey || e.shiftKey) return;
    const k = e.key.toLowerCase();
    if (k === "m") return run(() => setPrefs({ muted: !getPrefs().muted }));
    if (k === "s") return run(() => void player.setShuffle(!getPlayerState().shuffle));
    if (k === "r") return run(() => void player.setRepeat(NEXT_REPEAT[getPlayerState().repeat]));
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
