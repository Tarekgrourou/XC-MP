// What an album's main button does (1.4 CR-43): goes on with the loaded track, pauses it, goes on where the listener
// stopped (Home's rule, N17), or plays from the start.
export type AlbumPlay = "resume" | "pause" | "resumeAt" | "play";

export interface Loaded {
  state: "stopped" | "playing" | "paused";
  /** the album of the loaded track */
  albumId?: number;
  /** the name of the list it was started from */
  from?: string | null;
}

/** The queue keeps only the name of what it was started from, so "started from this album" is: a track of this album, in a
    list with its title. A song of it inside a playlist is not. */
export function albumPlay(album: { id: number; title: string }, loaded: Loaded, resume: unknown): AlbumPlay {
  if (loaded.state !== "stopped" && loaded.albumId === album.id && loaded.from === album.title) return loaded.state === "playing" ? "pause" : "resume";
  return resume ? "resumeAt" : "play";
}

const CUT = 24;
/** A song title short enough for a button. */
export function shortTitle(title: string): string {
  const all = [...title];
  return all.length <= CUT + 1 ? title : `${all.slice(0, CUT).join("").trimEnd()}…`;
}
