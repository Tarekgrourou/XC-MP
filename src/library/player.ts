// Playback state for the UI. The engine lives in Rust; this store only mirrors "player-state" /
// "queue-changed" and sends commands. Position is interpolated between 10 Hz updates for a smooth bar.
import type { IconName } from "../ui/icon-names";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usingRealLibrary } from "./client";
import { getPrefs, subscribePrefs } from "../prefs/prefs";
import { t as tr } from "../i18n";
import { latest } from "./latest";
import { reporting } from "./loads";
import { settle, type PendingSeek } from "./seek";
import type { TrackRow } from "./types";

type PlayState = "stopped" | "playing" | "paused";
export type RepeatMode = "off" | "all" | "one";

export interface OutputDevice {
  id: string;
  /** as Windows writes it: "Speakers (PRO X 2 LIGHTSPEED)" */
  name: string;
  isDefault: boolean;
  /** "PRO X 2 LIGHTSPEED" */
  adapter?: string;
  /** the name without the adapter: "Speakers" */
  label: string;
  kind: "speakers" | "headphones" | "hdmi" | "digital" | "other";
  /** the chosen device, not connected now */
  missing: boolean;
}

interface PlayerState {
  state: PlayState;
  /** the play instance: changes with every track start, also when the same track starts again */
  seq: number;
  track: TrackRow | null;
  positionMs: number;
  durationMs: number;
  output: OutputDevice | null;
  outputLost: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Signal path: rate the engine writes to the Windows mixer, and the ReplayGain applied to this track (dB). */
  outRate: number | null;
  gainDb: number | null;
  /** Play has something to start, also when no track is loaded (the queue ended) */
  canPlay: boolean;
}

export interface QueueView {
  now: TrackRow | null;
  upNext: TrackRow[];
  contextName: string | null;
  contextUpcoming: TrackRow[];
  /** place of the first of them in the play order (for `jump`) */
  contextStart: number;
  contextRemaining: number;
  /** length of everything still to come; tracks of unknown length are left out */
  remainingMs: number;
  history: TrackRow[];
  shuffle: boolean;
  repeat: RepeatMode;
}

type ToastInput =
  | { kind: "output-lost"; device: string }
  | { kind: "output-restored"; device: string }
  | { kind: "unplayable"; title: string; format: string }
  /** 5D: result of a user action, optionally with Undo (INTERACTION-PATTERNS § Feedback: 5 s; delete playlist 10 s) */
  | { kind: "info"; text: string; failed?: boolean; action?: { label: string; icon?: IconName; run: () => void }; ttl?: number };
export type Toast = ToastInput & { id: number };

const EMPTY: PlayerState = { state: "stopped", seq: 0, track: null, positionMs: 0, durationMs: 0, output: null, outputLost: false, shuffle: false, repeat: "off", outRate: null, gainDb: null, canPlay: false };

let state: PlayerState = EMPTY;
let stateAt = 0; // performance.now() when `state` arrived
let seeking: PendingSeek | null = null;
let queue: QueueView | null = null;
let toasts: Toast[] = [];
let toastId = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const invoke = <T,>(cmd: string, args?: Record<string, unknown>) =>
  import("@tauri-apps/api/core").then((m) => m.invoke<T>(cmd, args));

const newestQueue = latest();
const refreshQueue = () =>
  newestQueue(invoke<QueueView>("queue_view"), (q) => {
    queue = q;
    emit();
  });

function pushToast(t: ToastInput) {
  const toast: Toast = { ...t, id: ++toastId };
  // S-10: "reconnected · Resume" replaces "disconnected"
  if (t.kind === "output-restored") toasts = toasts.filter((x) => x.kind !== "output-lost");
  toasts = [...toasts.filter((x) => x.kind !== t.kind || t.kind === "unplayable"), toast];
  emit();
  if (t.kind === "unplayable") setTimeout(() => dismissToast(toast.id), 8000); // S-07: closes after 8 s
}

/** A toast for the result of a user action (`failed`: warning mark, not a check). Replaces an earlier info toast. */
export function pushInfoToast(t: { text: string; failed?: boolean; action?: { label: string; icon?: IconName; run: () => void }; ttl?: number }) {
  const toast: Toast = { kind: "info", ...t, id: ++toastId };
  toasts = [...toasts.filter((x) => x.kind !== "info"), toast];
  emit();
  setTimeout(() => dismissToast(toast.id), t.ttl ?? 5000);
}

/** For commands the user asked for: a failure shows an error toast and is still thrown (it goes to the log), so what
    follows does not run as if it had worked. Volume and seek are left out: they are sent many times a second. */
export const act = reporting(() => pushInfoToast({ text: tr("action.failed"), failed: true }));

/** Progress of a long action: changes the text in place and stays until the result toast replaces it. */
export function pushProgressToast(text: string) {
  const now = toasts.find((x) => x.kind === "info" && x.ttl === Infinity);
  toasts = now ? toasts.map((x) => (x === now ? { ...now, text } as Toast : x)) : [...toasts.filter((x) => x.kind !== "info"), { kind: "info", text, ttl: Infinity, id: ++toastId }];
  emit();
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

let started = false;
function start() {
  if (started || !usingRealLibrary) return;
  started = true;
  void invoke<PlayerState>("player_state").then((s) => {
    if (stateAt) return; // the engine reported meanwhile: that is newer
    state = s;
    stateAt = performance.now();
    emit();
  });
  void refreshQueue();
  // Settings › Playback: ReplayGain and When the queue ends follow the prefs (sent at start and on change)
  let sent = "";
  const syncEngine = () => {
    const { replayGain, queueEnd } = getPrefs();
    if (sent === replayGain + queueEnd) return;
    sent = replayGain + queueEnd;
    void invoke("player_set_replaygain", { mode: replayGain });
    void invoke("player_set_queue_end", { wrap: queueEnd === "repeat" });
  };
  syncEngine();
  subscribePrefs(syncEngine);
  void import("@tauri-apps/api/event").then(({ listen }) => {
    void listen<PlayerState>("player-state", (e) => {
      stateAt = performance.now();
      // after a seek, reports from before it are still on their way: the bar stays at the new place
      const s = settle(seeking, { seq: e.payload.seq, positionMs: e.payload.positionMs, playing: e.payload.state === "playing" }, stateAt);
      seeking = s.pending;
      state = { ...e.payload, positionMs: s.positionMs };
      emit();
    });
    void listen("queue-changed", () => void refreshQueue());
    void listen<string>("output-lost", (e) => pushToast({ kind: "output-lost", device: e.payload }));
    void listen<string>("output-restored", (e) => pushToast({ kind: "output-restored", device: e.payload }));
    void listen<{ title: string; format: string }>("track-unplayable", (e) => pushToast({ kind: "unplayable", ...e.payload }));
  });
}

const subscribe = (l: () => void) => {
  start();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const usePlayer = () => useSyncExternalStore(subscribe, () => state);
export const useQueue = () => useSyncExternalStore(subscribe, () => queue);
export const useToasts = () => useSyncExternalStore(subscribe, () => toasts);

/** Position that advances between engine updates while playing. 10 updates a second: under 1 px a step even on the
 *  widest seek bar (full screen, 2-minute track), where a per-frame re-render cost ~25 % of the main thread. */
const POSITION_TICK_MS = 100;
/** `every`: another step; 0: no updates of its own */
export function usePosition(every = POSITION_TICK_MS) {
  const s = usePlayer();
  const [, tick] = useState(0);
  useEffect(() => {
    if (s.state !== "playing" || !every) return;
    const id = window.setInterval(() => tick((n) => n + 1), every);
    return () => window.clearInterval(id);
  }, [s.state, every]);
  const extra = s.state === "playing" ? performance.now() - stateAt : 0;
  return Math.min(s.durationMs || Infinity, s.positionMs + extra);
}

// ---------- commands ----------
export const player = {
  available: usingRealLibrary,
  playView: (viewId: number, index: number, name: string) => act(invoke("player_play_view", { viewId, index, name })),
  playIds: (ids: number[], index: number, name: string) => act(invoke("player_play_ids", { ids, index, name })),
  shuffleIds: (ids: number[], name: string) => act(invoke("player_shuffle_ids", { ids, name })),
  toggle: () => act(invoke("player_toggle")),
  pause: () => act(invoke("player_set_paused", { paused: true })),
  resume: () => act(invoke("player_set_paused", { paused: false })),
  seek: (ms: number) => {
    // optimistic: the bar jumps now and stays until the engine confirms (`settle`)
    const to = Math.max(0, Math.round(ms));
    state = { ...state, positionMs: to };
    stateAt = performance.now();
    seeking = { seq: state.seq, ms: to, at: stateAt };
    emit();
    return invoke("player_seek", { ms: to });
  },
  next: () => act(invoke("player_next")),
  previous: () => act(invoke("player_previous")),
  setVolume: (volume: number, muted: boolean) => invoke("player_set_volume", { volume, muted }),
  setShuffle: (on: boolean) => act(invoke("player_set_shuffle", { on })),
  setRepeat: (repeat: RepeatMode) => act(invoke("player_set_repeat", { repeat })),
  /** the connected outputs; `chosen` comes first, marked missing, when it is not connected */
  outputs: (chosen: string | null = null) => invoke<OutputDevice[]>("player_outputs", { chosen }),
  setOutput: (id: string | null) => act(invoke("player_set_output", { id })),
  add: (ids: number[], next: boolean) => act(invoke("queue_add", { ids, next })),
  /** Play the context track at `at` in the play order now; false when another track is there by now. */
  jump: (at: number, trackId: number) => act(invoke<boolean>("queue_jump", { at, trackId })),
  removeUpNext: (index: number) => act(invoke("queue_remove", { index })),
  /** Up next: the entry at `from` goes before the one now at `to` (5D, Alt ↑ / Alt ↓). */
  moveUpNext: (from: number, to: number) => act(invoke("queue_move", { from, to })),
  clearUpNext: () => act(invoke("queue_clear")),
};

// ---------- "what's playing" for list rows (changes only when the track or play state changes) ----------
let playingKey: { id: number; state: PlayState } = { id: 0, state: "stopped" };
export function usePlaying() {
  return useSyncExternalStore(subscribe, () => {
    const id = state.track?.id ?? 0;
    if (id !== playingKey.id || state.state !== playingKey.state) playingKey = { id, state: state.state };
    return playingKey;
  });
}

/** The playing album, for box marks (R7): its id, or -1 while
    stopped. Re-renders only when that changes. */
export function usePlayingAlbum(): number {
  return useSyncExternalStore(subscribe, () => (state.state !== "stopped" ? (state.track?.albumId ?? -1) : -1));
}

/** Current player state outside React (keyboard shortcuts). */
export const getPlayerState = (): PlayerState => state;
export const subscribePlayer = (l: () => void) => subscribe(l);
