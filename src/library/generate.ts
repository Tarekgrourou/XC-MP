// Seeded mock library generator (Stage 2). Columnar: typed arrays + interned strings, no array of row objects.
// Awkward data on purpose: missing year / genre / album / format, Arabic, CJK and accented names, very long
// titles, duplicate titles, and a few missing files.

export interface Library {
  n: number;
  titles: string[];
  artists: string[];
  albums: string[];
  formats: string[]; // index 0 = unknown (no badge)
  trackArtist: Int32Array;
  trackAlbum: Int32Array; // -1 = no album
  trackNo: Uint8Array;
  disc: Uint8Array;
  duration: Uint16Array; // seconds
  year: Uint16Array; // 0 = unknown
  format: Uint8Array; // index into formats
  favorite: Uint8Array;
  missing: Uint8Array;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  "lantern weather harbour static bloom glass house paper river salt road copper sky kestrel mirror hold " +
  "drift tide hymn ferry light gull wall under tow sea low orbit north quiet field notes still water ember " +
  "morning silver hollow cedar winter echo velvet signal stone garden ghost hardware summer hours fading " +
  "neon desert island cloud atlas falling slowly ocean floor marble city dust golden hour violet storm " +
  "blue line west coast long night radio silence open window distant shore after rain first frost"
).split(" ");
const ACCENTED = "Éloïse Søren Müller Ñandú Brontë Dvořák Fauré Łódź Œuvre Zoë Ångström Café Jürgen Mañana".split(" ");
const ARABIC_WORDS = "سهر الليل مدينة الضوء بحر قمر رياح وطن حنين نور صباح غيم طريق ذاكرة".split(" ");
const ARABIC_NAMES = "ليلى حداد|عمر خليل|نور الهدى|فيروز سالم|سامي ناصر|هالة منصور".split("|");
const CJK_WORDS = "夜 雨 光 海 風 夢 空 花 月 星 街 青".split(" ");
const CJK_NAMES = "坂本 遥|林 晓|김 서연|山田 葵|陳 明".split("|");
const FIRST = "Mira Juno Elena Tomas Ash Rowan Iris Felix Nadia Otto Clara Leo Maya Hugo Sana Ivo Lena Theo Ada Milo".split(" ");
const LAST = "Okafor Vale Marsh Reyes Grove Lind Hart Novak Sato Berg Quinn Moreau Costa Ilves Park Byrne Adler Voss".split(" ");
const BANDS = "Cartographers Lighthouses Satellites Weathermen Archivists Pilots Orchards Radios Sleepers Machines".split(" ");
const FORMATS = ["", "FLAC 16/44.1", "FLAC 24/96", "FLAC 24/48", "MP3 320", "MP3 V0", "AAC 256", "ALAC 16/44.1", "Opus 160"];
const FORMAT_WEIGHTS = [0.03, 0.42, 0.14, 0.06, 0.18, 0.04, 0.08, 0.03, 0.02];

export function generateLibrary(count: number, seed: number): Library {
  const rnd = mulberry32(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const phrase = (min: number, max: number) => {
    const k = min + Math.floor(rnd() * (max - min + 1));
    const w: string[] = [];
    for (let i = 0; i < k; i++) w.push(i === 0 ? cap(pick(WORDS)) : pick(WORDS));
    return w.join(" ");
  };
  const weighted = () => {
    let r = rnd();
    for (let i = 0; i < FORMAT_WEIGHTS.length; i++) if ((r -= FORMAT_WEIGHTS[i]) < 0) return i;
    return 1;
  };

  // ~2,000 artists
  const artists: string[] = [];
  const artistScript: number[] = []; // 0 latin, 1 arabic, 2 cjk
  const seen = new Set<string>();
  while (artists.length < Math.round(count / 50)) {
    const r = rnd();
    let name: string;
    let script = 0;
    if (r < 0.05) (name = `${pick(ARABIC_NAMES)} ${pick(ARABIC_WORDS)}`), (script = 1);
    else if (r < 0.08) (name = `${pick(CJK_NAMES)}${pick(CJK_WORDS)}`), (script = 2);
    else if (r < 0.14) name = `${pick(ACCENTED)} ${pick(LAST)}`;
    else if (r < 0.4) name = `The ${cap(pick(WORDS))} ${pick(BANDS)}`;
    else name = `${pick(FIRST)} ${pick(LAST)}${rnd() < 0.3 ? ` ${cap(pick(WORDS))}` : ""}`;
    if (seen.has(name)) continue;
    seen.add(name);
    artists.push(name);
    artistScript.push(script);
  }

  const titles: string[] = new Array(count);
  const albums: string[] = [];
  const trackArtist = new Int32Array(count);
  const trackAlbum = new Int32Array(count);
  const trackNo = new Uint8Array(count);
  const disc = new Uint8Array(count);
  const duration = new Uint16Array(count);
  const year = new Uint16Array(count);
  const format = new Uint8Array(count);
  const favorite = new Uint8Array(count);
  const missing = new Uint8Array(count);

  const word = (script: number) =>
    script === 1 ? pick(ARABIC_WORDS) : script === 2 ? pick(CJK_WORDS) : null;

  let i = 0;
  while (i < count) {
    const a = Math.floor(rnd() * artists.length);
    const script = artistScript[a];
    const single = rnd() < 0.03; // loose tracks without an album
    const albumId = single ? -1 : albums.length;
    if (!single) albums.push(script ? `${word(script)} ${word(script)}` : phrase(1, 3));
    const albumYear = rnd() < 0.08 ? 0 : 1965 + Math.floor(rnd() * 60);
    const albumFormat = weighted();
    const discs = rnd() < 0.06 ? 2 : 1;
    const perDisc = single ? 1 : 6 + Math.floor(rnd() * 12);
    for (let d = 1; d <= discs && i < count; d++) {
      for (let tn = 1; tn <= perDisc && i < count; tn++, i++) {
        const r = rnd();
        let title: string;
        if (script) title = `${word(script)} ${word(script)}`;
        else if (r < 0.01) title = `${phrase(6, 10)} (${phrase(2, 4)} Version) [Live at the ${phrase(2, 3)}, ${1970 + Math.floor(rnd() * 50)}]`;
        else if (r < 0.03) title = "Intro"; // duplicate titles
        else title = phrase(1, 4);
        titles[i] = title;
        trackArtist[i] = a;
        trackAlbum[i] = albumId;
        trackNo[i] = tn;
        disc[i] = d;
        // log-normal-ish durations, 0:40 – 25:00
        duration[i] = Math.min(1500, Math.max(40, Math.round(Math.exp(5.3 + (rnd() + rnd() + rnd() - 1.5) * 0.9))));
        year[i] = rnd() < 0.02 ? 0 : albumYear;
        format[i] = rnd() < 0.02 ? 0 : albumFormat;
        favorite[i] = rnd() < 0.04 ? 1 : 0;
        missing[i] = rnd() < 0.002 ? 1 : 0;
      }
    }
  }
  return { n: count, titles, artists, albums, formats: FORMATS, trackArtist, trackAlbum, trackNo, disc, duration, year, format, favorite, missing };
}

/** Lowercase, accents removed, for filtering. */
export function fold(s: string) {
  return s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}
