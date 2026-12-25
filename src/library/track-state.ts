// What an action needs to know about its tracks (H2, H3): rows not loaded yet are asked from Rust, never guessed.
import { library, usingRealLibrary } from "./client.ts";

/** A TrackRow has all of it. */
export interface TrackState {
  id: number;
  rating?: number;
  favorite: boolean;
  missing: boolean;
  unsupported?: boolean;
  offline?: boolean;
}

/** The states of the tracks `ids`, in that order; a track that is gone from the library is left out. */
export async function trackStates(ids: number[]): Promise<TrackState[]> {
  if (!usingRealLibrary) return ids.map((id) => library().peek(id) ?? { id, favorite: false, missing: false, unsupported: false, offline: false });
  const { invoke } = await import("@tauri-apps/api/core");
  return decodeStates(ids, new Uint8Array(await invoke<ArrayBuffer>("track_states", { ids })));
}

/** Library::track_states: one byte per id. rating 1|2|4 · loved 8 · missing 16 · can't play 32 · offline 64 · in the library 128 */
export const decodeStates = (ids: number[], b: Uint8Array): TrackState[] =>
  ids.flatMap((id, i) => (b[i] & 128 ? [{ id, rating: b[i] & 7, favorite: !!(b[i] & 8), missing: !!(b[i] & 16), unsupported: !!(b[i] & 32), offline: !!(b[i] & 64) }] : []));

/** The targets of an action on the tracks `ids`: `rows` when all of them are loaded, else asked in one call. */
export function targetStates<T extends TrackState>(ids: number[], rows: (T | undefined)[], ask: (ids: number[]) => Promise<TrackState[]> = trackStates): Promise<TrackState[]> {
  return rows.length === ids.length && rows.every((r) => !!r) ? Promise.resolve(rows as T[]) : ask(ids);
}
