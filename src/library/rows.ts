// The compact row format, decoded (the scroll path; encoder: encode_rows in src-tauri/src/library.rs). On its own, without
// Vite or Tauri, so it can be tested: both sides are checked against the same bytes, scripts/tests/fixtures/rows.hex.
import type { TrackRow } from "./types";

const utf8 = new TextDecoder();

/** Decodes Library::rows_bin (src-tauri/src/library.rs): u32 count, then per row u32 id · u32 duration_ms ·
    u16 year · u8 flags · u16-length UTF-8 strings (title, then artist / album / format when flagged). */
export function decodeRows(buf: ArrayBuffer): TrackRow[] {
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let o = 0;
  const str = () => {
    const len = v.getUint16(o, true);
    const s = utf8.decode(bytes.subarray(o + 2, o + 2 + len));
    o += 2 + len;
    return s;
  };
  const n = v.getUint32(o, true);
  o += 4;
  const rows: TrackRow[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const id = v.getUint32(o, true);
    const durationMs = v.getUint32(o + 4, true);
    const year = v.getUint16(o + 8, true);
    const f = v.getUint8(o + 10);
    o += 11;
    const row: TrackRow = { id, title: str(), durationSec: durationMs / 1000, favorite: !!(f & 1), missing: !!(f & 2), unsupported: !!(f & 4), offline: !!(f & 8) };
    if (f & 16) row.artist = str();
    if (f & 32) row.album = str();
    if (f & 64) row.format = str();
    if (year) row.year = year;
    // optional columns (see rows_bin): u32 bitrate · u32 sample rate · u32 plays · f64 added · f64 last played · f64 size · genre? · path · u32 album · u32 artist · u8 rating ·
    // u16 disc · u16 track number (0 none)
    const bitrate = v.getUint32(o, true);
    const sampleRate = v.getUint32(o + 4, true);
    row.plays = v.getUint32(o + 8, true);
    row.addedAt = v.getFloat64(o + 12, true);
    const last = v.getFloat64(o + 20, true);
    row.size = v.getFloat64(o + 28, true);
    const hasGenre = v.getUint8(o + 36);
    o += 37;
    if (bitrate) row.bitrate = bitrate;
    if (sampleRate) row.sampleRate = sampleRate;
    if (last) row.lastPlayed = last;
    if (hasGenre) row.genre = str();
    row.path = str();
    const albumId = v.getUint32(o, true);
    const artistId = v.getUint32(o + 4, true);
    const rating = v.getUint8(o + 8);
    const disc = v.getUint16(o + 9, true);
    const trackNo = v.getUint16(o + 11, true);
    o += 13;
    if (albumId) row.albumId = albumId;
    if (artistId) row.artistId = artistId;
    if (rating) row.rating = rating;
    if (disc) row.disc = disc;
    if (trackNo) row.trackNo = trackNo;
    rows[i] = row;
  }
  return rows;
}

/** A window of an open view: a track that is gone since the view was made comes as id 0 and stays a gap in its place. */
export const decodeWindow = (buf: ArrayBuffer): (TrackRow | undefined)[] => decodeRows(buf).map((r) => (r.id ? r : undefined));
