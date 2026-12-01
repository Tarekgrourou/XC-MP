// Stage 1 mock library. Fictional names; replaced by the Rust library in Stage 3.
// Fields follow "show only metadata the library has": optional fields are simply absent.

export interface MockTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  format?: { codec: string; bitDepth?: number; sampleRateKhz?: number; bitrateKbps?: number };
}

export interface MockArtist {
  id: string;
  name: string;
  albums: { id: string; title: string; year?: number }[];
}

const t = (id: string, title: string, artist: string, album: string, durationSec: number, format?: MockTrack["format"]): MockTrack => ({
  id, title, artist, album, durationSec, format,
});

const FLAC_16 = { codec: "FLAC", bitDepth: 16, sampleRateKhz: 44.1 };
const FLAC_24 = { codec: "FLAC", bitDepth: 24, sampleRateKhz: 96 };

export const NOW_PLAYING: MockTrack = t("t0", "Lantern Weather", "Mira Okafor", "Salt Roads", 229, FLAC_24);

export const UP_NEXT: MockTrack[] = [
  t("t1", "Paper Harbour", "The Quiet Cartographers", "Inland", 302, FLAC_16),
  t("t2", "Static Bloom", "Juno Vale", "Low Orbit", 293, FLAC_16),
  t("t3", "Glasshouse", "Ashgrove", "Northern Lights Hotel", 192, { codec: "MP3", bitrateKbps: 320 }),
];

export const CONTEXT_NAME = "Salt Roads";
export const FROM_CONTEXT: MockTrack[] = [
  t("t4", "Low Tide Hymn", "Mira Okafor", "Salt Roads", 154, FLAC_24),
  t("t5", "Driftwood", "Mira Okafor", "Salt Roads", 128, FLAC_24),
  t("t6", "Ferry Lights", "Mira Okafor", "Salt Roads", 317, FLAC_24),
  t("t7", "Gull Song", "Mira Okafor", "Salt Roads", 164, FLAC_24),
  t("t8", "Harbour Wall", "Mira Okafor", "Salt Roads", 250, FLAC_24),
  t("t9", "Undertow", "Mira Okafor", "Salt Roads", 206, FLAC_24),
  t("t10", "Sea Glass", "Mira Okafor", "Salt Roads", 304, FLAC_24),
];

export const RECENT_FAVORITES: MockTrack[] = [
  t("f1", "Copper Sky, Parts 1–3", "Elena Marsh & The Northline Ensemble", "Copper Sky", 1107, FLAC_24),
  t("f2", "Kestrel", "Ashgrove", "Northern Lights Hotel", 606, FLAC_16),
  t("f3", "Mirrorwork", "Juno Vale", "Low Orbit", 259, FLAC_16),
  t("f4", "Hold", "Tomas Reyes", "Still Water", 206, FLAC_16),
  t("f5", "سهر", "ليلى حداد", "مدينة الضوء", 372, FLAC_24),
];

export const ARTISTS: MockArtist[] = [
  { id: "a1", name: "Ashgrove", albums: [{ id: "al1", title: "Northern Lights Hotel", year: 2019 }, { id: "al2", title: "Field Notes", year: 2016 }] },
  { id: "a2", name: "Elena Marsh", albums: [{ id: "al3", title: "Copper Sky", year: 2021 }] },
  { id: "a3", name: "Juno Vale", albums: [{ id: "al4", title: "Low Orbit", year: 2023 }] },
  { id: "a4", name: "Mira Okafor", albums: [{ id: "al5", title: "Salt Roads", year: 2024 }, { id: "al6", title: "Tidewater" }] },
  { id: "a5", name: "The Quiet Cartographers", albums: [{ id: "al7", title: "Inland", year: 2018 }] },
  { id: "a6", name: "Tomas Reyes", albums: [{ id: "al8", title: "Still Water", year: 2020 }] },
  { id: "a7", name: "ليلى حداد", albums: [{ id: "al9", title: "مدينة الضوء", year: 2022 }] },
];

export type PinnedKind = "artist" | "album" | "playlist" | "folder";
export const PINNED: { id: string; name: string; kind: PinnedKind }[] = [
  { id: "p1", name: "Mira Okafor", kind: "artist" },
  { id: "p2", name: "Low Orbit", kind: "album" },
  { id: "p3", name: "Night Drives", kind: "playlist" },
  { id: "p4", name: "Moods", kind: "folder" },
  { id: "p5", name: "Still Water", kind: "album" },
];

export const PLAYLISTS = [
  { id: "pl1", name: "Night Drives", count: 24 },
  { id: "pl2", name: "Focus", count: 41 },
  { id: "pl3", name: "Sunday Morning", count: 17 },
];

export const SOURCES = [
  { id: "s1", path: "D:\\Music", status: "up to date" as const, tracks: 812 },
  { id: "s2", path: "E:\\Archive\\Lossless", status: "up to date" as const, tracks: 26 },
];

export const LIBRARY_COUNTS = { albums: 80, artists: 44, tracks: 838 };

export const OUTPUT_DEVICE = "Speakers (USB Audio DAC)";

export function formatTime(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** Quality badge text, or undefined when the format is unknown (D-04: never "Format unknown"). */
export function formatLabel(f?: MockTrack["format"]) {
  if (!f) return undefined;
  if (f.bitDepth && f.sampleRateKhz) return `${f.codec} ${f.bitDepth}/${f.sampleRateKhz}`;
  if (f.bitrateKbps) return `${f.codec} ${f.bitrateKbps}`;
  return f.codec;
}
