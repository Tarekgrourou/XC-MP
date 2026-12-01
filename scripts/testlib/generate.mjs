// Seeded test library for Stage 3 (no real 100k collection needed).
// Writes real, valid audio files with hand-built tags so every edge case is exact:
//   FLAC  (silent CONSTANT frames, decodable, ~10 KB for 4 min) with Vorbis comments
//   MP3   (silent MPEG-1 L3 frames) with ID3v2.3 or ID3v2.4
// plus a manifest of what the scanner must find (albums, artists, years, unsupported files).
//
// Usage:  node scripts/testlib/generate.mjs D:\XCMP-TestLib [--count 100000] [--seed 7]
//         node scripts/testlib/generate.mjs D:\XCMP-TestLib --lock     (deny read on Locked/, for S-08)
//         node scripts/testlib/generate.mjs D:\XCMP-TestLib --unlock
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2];
if (!OUT) throw new Error("usage: generate.mjs <outDir> [--count N] [--seed N] [--lock|--unlock]");
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const MARKER = join(OUT, ".xcmp-testlib");
const LOCKED = join(OUT, "Locked");

if (process.argv.includes("--lock") || process.argv.includes("--unlock")) {
  const user = process.env.USERNAME;
  if (process.argv.includes("--lock")) execFileSync("icacls", [LOCKED, "/deny", `${user}:(OI)(CI)(RX)`]);
  else execFileSync("icacls", [LOCKED, "/remove:d", user]);
  console.log("done");
  process.exit(0);
}

const COUNT = Number(arg("count", "100000"));
const SEED = Number(arg("seed", "7"));

// ---------- safety: only ever delete a folder this script created ----------
if (existsSync(OUT)) {
  if (!existsSync(MARKER)) throw new Error(`${OUT} exists and is not a test library (no .xcmp-testlib marker). Refusing to touch it.`);
  rmSync(OUT, { recursive: true, force: true });
}
mkdirSync(OUT, { recursive: true });
writeFileSync(MARKER, `xcmp test library · seed ${SEED} · count ${COUNT}\n`);

// ---------- seeded random ----------
let s = SEED >>> 0;
const rnd = () => {
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);

const WORDS = "lantern weather harbour static bloom glass house paper river salt road copper sky kestrel mirror hold drift tide hymn ferry light gull wall under sea low orbit north quiet field still water ember morning silver hollow cedar winter echo velvet signal stone garden ghost summer hours neon desert island cloud atlas ocean floor marble city dust golden violet storm blue line coast night radio window shore rain frost".split(" ");
const phrase = (a, b) => Array.from({ length: int(a, b) }, (_, i) => (i ? pick(WORDS) : cap(pick(WORDS)))).join(" ");
const ARABIC = "سهر الليل مدينة الضوء بحر قمر رياح وطن حنين نور صباح غيم طريق ذاكرة".split(" ");
const CJK = "夜 雨 光 海 風 夢 空 花 月 星 街 青".split(" ");
const FIRST = "Mira Juno Elena Tomas Ash Rowan Iris Felix Nadia Otto Clara Leo Maya Hugo Sana Ivo Lena Theo Ada Milo".split(" ");
const LAST = "Okafor Vale Marsh Reyes Grove Lind Hart Novak Sato Berg Quinn Moreau Costa Ilves Park Byrne Adler Voss".split(" ");
const BANDS = "Cartographers Lighthouses Satellites Weathermen Archivists Pilots Orchards Radios Sleepers Machines".split(" ");
// Names with an internal slash must survive ID3v2.3 splitting.
const SLASH_NAMES = ["AC/DC", "Sun/Moon Theory", "Fox/Hound", "Up/Down Club"];
const SAME_NAMED_ALBUMS = ["Greatest Hits", "Live", "Untitled", "Demos", "Anthology"];

const artistPool = new Set(SLASH_NAMES);
while (artistPool.size < Math.round(COUNT / 50)) {
  const r = rnd();
  if (r < 0.05) artistPool.add(`${pick(ARABIC)} ${pick(ARABIC)}`);
  else if (r < 0.08) artistPool.add(`${pick(CJK)}${pick(CJK)} ${pick(CJK)}`);
  else if (r < 0.12) artistPool.add(`${pick(["Éloïse", "Søren", "Jürgen", "Zoë", "Ñandú"])} ${pick(LAST)}`);
  else if (r < 0.4) artistPool.add(`The ${cap(pick(WORDS))} ${pick(BANDS)}`);
  else artistPool.add(`${pick(FIRST)} ${pick(LAST)}${rnd() < 0.3 ? ` ${cap(pick(WORDS))}` : ""}`);
}
const ARTISTS = [...artistPool];
const titleFor = (artist) =>
  /[\u0600-\u06FF]/.test(artist) ? `${pick(ARABIC)} ${pick(ARABIC)}` : /[\u3040-\u9FFF]/.test(artist) ? `${pick(CJK)}${pick(CJK)}` : phrase(1, 4);

// ---------- byte helpers ----------
const crc8 = (buf) => {
  let c = 0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
};
const crc16 = (buf) => {
  let c = 0;
  for (const b of buf) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
};
const u32le = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const u32be = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const syncsafe = (n) => Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
const utf8num = (n) => {
  if (n < 0x80) return [n];
  if (n < 0x800) return [0xc0 | (n >> 6), 0x80 | (n & 0x3f)];
  return [0xe0 | (n >> 12), 0x80 | ((n >> 6) & 0x3f), 0x80 | (n & 0x3f)];
};

// ---------- FLAC: 44.1 kHz, 16-bit stereo, block size 16384, CONSTANT (silent) subframes ----------
const BS = 16384;
function flacFrame(num, blockSize) {
  const head = [0xff, 0xf8, ((blockSize === BS ? 0b1110 : 0b0111) << 4) | 0b1001, (0b0001 << 4) | (0b100 << 1), ...utf8num(num)];
  if (blockSize !== BS) head.push(((blockSize - 1) >> 8) & 0xff, (blockSize - 1) & 0xff);
  head.push(crc8(Buffer.from(head)));
  const body = Buffer.from([...head, 0, 0, 0, 0, 0, 0]); // 2 × (subframe header CONSTANT + 16-bit value 0)
  const c = crc16(body);
  return Buffer.concat([body, Buffer.from([c >> 8, c & 0xff])]);
}
const MAX_FRAMES = Math.ceil((1500 * 44100) / BS) + 1;
const fullFrames = [];
const frameOffset = [0];
for (let i = 0; i < MAX_FRAMES; i++) {
  fullFrames.push(flacFrame(i, BS));
  frameOffset.push(frameOffset[i] + fullFrames[i].length);
}
const FRAMES = Buffer.concat(fullFrames);

function metaBlock(type, body, last) {
  const h = Buffer.from([(last ? 0x80 : 0) | type, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff]);
  return Buffer.concat([h, body]);
}
function streaminfo(totalSamples) {
  const b = Buffer.alloc(34);
  b.writeUInt16BE(BS, 0);
  b.writeUInt16BE(BS, 2);
  const v = (44100n << 44n) | (1n << 41n) | (15n << 36n) | BigInt(totalSamples);
  b.writeBigUInt64BE(v, 10);
  return b;
}
/** fields: [key, value: string | Buffer] — repeated keys allowed (Vorbis multi-value). */
function vorbis(fields) {
  const vendor = Buffer.from("xcmp-testlib");
  const parts = [u32le(vendor.length), vendor, u32le(fields.length)];
  for (const [k, v] of fields) {
    const entry = Buffer.concat([Buffer.from(`${k}=`), Buffer.isBuffer(v) ? v : Buffer.from(v, "utf8")]);
    parts.push(u32le(entry.length), entry);
  }
  return Buffer.concat(parts);
}
function picture(bytes) {
  const mime = Buffer.from("image/jpeg");
  // Zero-filled payload: only models the read cost of embedded art. Never displayed, not artwork.
  return Buffer.concat([u32be(3), u32be(mime.length), mime, u32be(0), u32be(600), u32be(600), u32be(24), u32be(0), u32be(bytes), Buffer.alloc(bytes)]);
}
function flacFile(seconds, fields, artBytes) {
  const total = seconds * 44100;
  const full = Math.floor(total / BS);
  const rem = total - full * BS;
  const blocks = [metaBlock(0, streaminfo(total), !fields && !artBytes)];
  if (fields) blocks.push(metaBlock(4, vorbis(fields), !artBytes));
  if (artBytes) blocks.push(metaBlock(6, picture(artBytes), true));
  const frames = [FRAMES.subarray(0, frameOffset[full])];
  if (rem) frames.push(flacFrame(full, rem));
  return Buffer.concat([Buffer.from("fLaC"), ...blocks, ...frames]);
}

// ---------- MP3: ID3v2 + silent MPEG-1 Layer III frames (128 kbps, 44.1 kHz, mono) ----------
const MP3_FRAME = Buffer.alloc(417);
MP3_FRAME.set([0xff, 0xfb, 0x90, 0xc0]);
const MP3_AUDIO = Buffer.concat(Array.from({ length: 38 }, () => MP3_FRAME)); // ≈ 1 s

const latin1ok = (str) => [...str].every((c) => c.charCodeAt(0) <= 0xff);
/** Text frame body. v3: Latin-1 or UTF-16 BOM; v4: UTF-8 with \0 between values. raw Buffer = exact bytes. */
function textBody(ver, value) {
  if (Buffer.isBuffer(value)) return value;
  const values = Array.isArray(value) ? value : [value];
  if (ver === 4) return Buffer.concat([Buffer.from([3]), Buffer.from(values.join("\0"), "utf8")]);
  const str = values.join(" / ");
  if (latin1ok(str)) return Buffer.concat([Buffer.from([0]), Buffer.from(str, "latin1")]);
  return Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from(str, "utf16le")]);
}
function txxxBody(ver, desc, value) {
  if (ver === 4) return Buffer.concat([Buffer.from([3]), Buffer.from(desc), Buffer.from([0]), Buffer.from(value)]);
  return Buffer.concat([Buffer.from([0]), Buffer.from(desc, "latin1"), Buffer.from([0]), Buffer.from(value, "latin1")]);
}
function id3(ver, frames) {
  const parts = frames.map(([id, body]) => {
    const h = Buffer.alloc(10);
    h.write(id, 0, "latin1");
    if (ver === 4) syncsafe(body.length).copy(h, 4);
    else h.writeUInt32BE(body.length, 4);
    return Buffer.concat([h, body]);
  });
  const content = Buffer.concat([...parts, Buffer.alloc(256)]);
  return Buffer.concat([Buffer.from("ID3"), Buffer.from([ver, 0, 0]), syncsafe(content.length), content]);
}

// ---------- year values (some malformed on purpose → expected NULL) ----------
function yearTag(year) {
  const r = rnd();
  if (r < 0.03) return { tag: pick(["2023-04", "abcd", "19xx", "0", "99999", "20O1"]), expect: null };
  if (r < 0.1) return { tag: `${year}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`, expect: year };
  return { tag: String(year), expect: year };
}

// ---------- plan albums ----------
// log-normal-ish durations: median ≈ 3.3 min, 40 s – 25 min
const duration = () => Math.min(1500, Math.max(40, Math.round(Math.exp(5.3 + (rnd() + rnd() + rnd() - 1.5) * 0.9))));
const safe = (name) => name.replace(/[<>:"/\\|?*]/g, "_").replace(/[. ]+$/, "") || "_";
const manifest = { seed: SEED, count: COUNT, albums: [], checks: [], unsupported: [], ignored: [], files: 0 };
let written = 0;
let albumSeq = 0;

function writeFile(path, buf) {
  writeFileSync(path, buf);
  written++;
}

/** One intended album. Every track written here must end up in the same album, and no other. */
const usedKeys = new Set();
function writeAlbum(opts) {
  const { albumArtist, compilation, mbid, discs, artistsFor, format, untagged, noAlbumArtist } = opts;
  let { dir, albumTitle } = opts;
  // Intended albums must stay distinct under the grouping rules: unique (album artist, title) and own folder.
  if (albumTitle != null) {
    const base = albumTitle;
    for (let k = 2; usedKeys.has(`${albumArtist ?? ""}|${albumTitle.toLowerCase()}`); k++) albumTitle = `${base} ${k}`;
    usedKeys.add(`${albumArtist ?? ""}|${albumTitle.toLowerCase()}`);
    if (albumTitle !== base) dir = `${dir} ${albumTitle.slice(base.length).trim()}`;
  }
  const id = ++albumSeq;
  if (existsSync(dir)) dir = `${dir} [${id}]`;
  const year = int(1965, 2025);
  const y = yearTag(year); // one year tag per album (malformed ones apply to the whole album)
  const album = { id, dir, title: untagged || albumTitle == null ? null : albumTitle, paths: [] };
  mkdirSync(dir, { recursive: true });
  let n = 0;
  for (let d = 1; d <= discs; d++) {
    const tracks = int(6, 14);
    for (let t = 1; t <= tracks && written < COUNT - RESERVED; t++) {
      n++;
      const artists = artistsFor(t);
      const title = titleFor(artists[0]);
      const fmt = format ?? (rnd() < 0.75 ? "flac" : rnd() < 0.5 ? "mp3v3" : "mp3v4");
      const fname = `${discs > 1 ? `${d}-` : ""}${String(t).padStart(2, "0")} ${safe(title)}.${fmt === "flac" ? "flac" : "mp3"}`;
      const path = join(dir, fname);
      // Album string varies in case on some MB-tagged tracks: the release group id must still group them.
      const albumStr = albumTitle != null && mbid && t % 3 === 0 ? albumTitle.toUpperCase() : albumTitle;
      let buf;
      if (untagged) {
        buf = fmt === "flac" ? flacFile(duration(), null, 0) : MP3_AUDIO;
      } else if (fmt === "flac") {
        const f = [["TITLE", title], ...artists.map((a) => ["ARTIST", a])];
        if (albumStr != null) f.push(["ALBUM", albumStr]);
        if (albumArtist && !noAlbumArtist) f.push(["ALBUMARTIST", albumArtist]);
        if (compilation) f.push(["COMPILATION", "1"]);
        if (mbid) f.push(["MUSICBRAINZ_RELEASEGROUPID", mbid]);
        f.push(["TRACKNUMBER", `${t}/${tracks}`], ["DISCNUMBER", `${d}/${discs}`], ["DATE", y.tag]);
        buf = flacFile(duration(), f, rnd() < 0.01 ? int(300, 600) * 1024 : 0);
      } else {
        const ver = fmt === "mp3v4" ? 4 : 3;
        const fr = [["TIT2", textBody(ver, title)], ["TPE1", textBody(ver, artists)]];
        if (albumStr != null) fr.push(["TALB", textBody(ver, albumStr)]);
        if (albumArtist && !noAlbumArtist) fr.push(["TPE2", textBody(ver, albumArtist)]);
        if (compilation) fr.push(["TCMP", textBody(ver, "1")]);
        if (mbid) fr.push(["TXXX", txxxBody(ver, "MusicBrainz Release Group Id", mbid)]);
        fr.push(["TRCK", textBody(ver, `${t}/${tracks}`)], ["TPOS", textBody(ver, `${d}/${discs}`)], [ver === 4 ? "TDRC" : "TYER", textBody(ver, y.tag)]);
        buf = Buffer.concat([id3(ver, fr), MP3_AUDIO]);
      }
      writeFile(path, buf);
      album.paths.push(path);
      if (!untagged && (artists.length > 1 || artists.some((a) => a.includes("/")) || y.expect !== year || rnd() < 0.002)) {
        manifest.checks.push({ path, artists, year: y.expect, disc: d, track: t, format: fmt });
      }
    }
  }
  if (album.paths.length) manifest.albums.push(album);
}

const RESERVED = Math.round(COUNT * 0.006); // awkward files written at the end
const root = (...p) => join(OUT, "Music", ...p.map(safe));

const mbidFor = () => `${(rnd() * 2 ** 32 >>> 0).toString(16).padStart(8, "0")}-${int(4096, 65535).toString(16)}-4${int(256, 4095).toString(16)}-a${int(256, 4095).toString(16)}-${(rnd() * 2 ** 48).toString(16).replace(".", "").slice(0, 12).padEnd(12, "0")}`;

while (written < COUNT - RESERVED) {
  const r = rnd();
  const artist = pick(ARTISTS);
  const solo = () => [artist];
  if (r < 0.05) {
    // compilation: TCMP / COMPILATION flag, or album artist "Various Artists"
    const title = `${phrase(1, 3)} Collection`;
    const flagged = rnd() < 0.5;
    writeAlbum({ dir: root("Compilations", title), albumTitle: title, albumArtist: flagged ? undefined : "Various Artists", compilation: flagged, discs: rnd() < 0.2 ? 2 : 1, artistsFor: () => [pick(ARTISTS)] });
  } else if (r < 0.09) {
    // same-named album by different artists ("Greatest Hits" × many)
    const title = pick(SAME_NAMED_ALBUMS);
    writeAlbum({ dir: root(artist, title), albumTitle: title, albumArtist: artist, discs: 1, artistsFor: solo });
  } else if (r < 0.19) {
    // MusicBrainz release group id, album string varies in case across tracks
    const title = phrase(1, 3);
    writeAlbum({ dir: root(artist, title), albumTitle: title, albumArtist: artist, mbid: mbidFor(), discs: rnd() < 0.15 ? 2 : 1, artistsFor: solo });
  } else if (r < 0.25) {
    // multi-disc box set
    const title = `${phrase(1, 2)} Box`;
    writeAlbum({ dir: root(artist, title), albumTitle: title, albumArtist: artist, discs: int(2, 3), artistsFor: solo });
  } else if (r < 0.33) {
    // multi-artist tracks (Vorbis repeated fields / v2.3 " / " and ";" / v2.4 null separators)
    const title = phrase(1, 3);
    const guests = () => (rnd() < 0.5 ? [artist, pick(ARTISTS)] : [artist, pick(ARTISTS), pick(SLASH_NAMES)]);
    writeAlbum({ dir: root(artist, title), albumTitle: title, albumArtist: artist, discs: 1, artistsFor: (t) => (t % 2 ? guests() : [artist]) });
  } else if (r < 0.35) {
    // album tag, but no album artist and no compilation flag: grouped by folder + album + year
    const title = phrase(1, 3);
    writeAlbum({ dir: root("No Album Artist", title), albumTitle: title, albumArtist: undefined, noAlbumArtist: true, discs: 1, artistsFor: () => [pick(ARTISTS)] });
  } else if (r < 0.36) {
    // completely untagged folder: grouped by folder
    writeAlbum({ dir: root("Untagged", `Rip ${albumSeq}`), albumTitle: null, untagged: true, discs: 1, artistsFor: solo });
  } else if (r < 0.37) {
    // tagged singles without an album tag: grouped by folder, album title NULL
    writeAlbum({ dir: root(artist, "Singles"), albumTitle: null, albumArtist: undefined, discs: 1, artistsFor: solo });
  } else {
    const title = phrase(1, 3);
    writeAlbum({ dir: root(artist, title), albumTitle: title, albumArtist: artist, discs: 1, artistsFor: solo });
  }
  if (albumSeq % 500 === 0) process.stdout.write(`\r${written} files…`);
}

// ---------- awkward files ----------
const awk = join(OUT, "Music", "Awkward");
mkdirSync(awk, { recursive: true });
const unsupported = (name, buf) => {
  const p = join(awk, name);
  writeFile(p, buf);
  manifest.unsupported.push(p);
};
for (let i = 0; written < COUNT && i < RESERVED; i++) {
  const k = i % 10;
  if (k === 0) unsupported(`corrupt ${i}.flac`, Buffer.from(Array.from({ length: 4096 }, () => int(0, 255))));
  else if (k === 1) unsupported(`not really ${i}.mp3`, Buffer.from("This is a text file with an mp3 extension.\n"));
  else if (k === 2) unsupported(`empty ${i}.flac`, Buffer.alloc(0));
  else if (k === 3) {
    const p = join(awk, `notes ${i}.txt`);
    writeFile(p, Buffer.from("liner notes\n"));
    manifest.ignored.push(p);
  } else if (k === 4) {
    // Shift-JIS bytes declared as Latin-1 (mojibake expected, no panic)
    const dir = join(awk, `Encoding ${i}`);
    mkdirSync(dir, { recursive: true });
    const sjis = Buffer.from([0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea]); // 日本語 in Shift-JIS
    const p = join(dir, "01 sjis.mp3");
    writeFile(p, Buffer.concat([id3(3, [["TIT2", Buffer.concat([Buffer.from([0]), sjis])], ["TPE1", textBody(3, "Encoding Test")], ["TALB", textBody(3, `Encoding ${i}`)], ["TPE2", textBody(3, "Encoding Test")]]), MP3_AUDIO]));
    manifest.albums.push({ id: ++albumSeq, dir, title: `Encoding ${i}`, paths: [p], encoding: "sjis-as-latin1" });
  } else if (k === 5) {
    // invalid UTF-8 in a Vorbis comment, and an odd-length UTF-16 frame in ID3v2.3
    const dir = join(awk, `Broken text ${i}`);
    mkdirSync(dir, { recursive: true });
    const p1 = join(dir, "01 bad utf8.flac");
    writeFile(p1, flacFile(60, [["TITLE", Buffer.from([0x42, 0x61, 0xff, 0xfe, 0x64])], ["ARTIST", "Broken Text"], ["ALBUM", `Broken text ${i}`], ["ALBUMARTIST", "Broken Text"]], 0));
    const p2 = join(dir, "02 bad utf16.mp3");
    writeFile(p2, Buffer.concat([id3(3, [["TIT2", Buffer.from([1, 0xff, 0xfe, 0x41, 0x00, 0x42])], ["TPE1", textBody(3, "Broken Text")], ["TALB", textBody(3, `Broken text ${i}`)], ["TPE2", textBody(3, "Broken Text")]]), MP3_AUDIO]));
    // The FLAC's tags read (bad bytes are replaced), so it groups by album artist + album.
    // The MP3's tags can't be decoded at all: it is read with audio properties only and groups by its folder
    // (cascade step 4). Two albums are expected here, not one.
    manifest.albums.push({ id: ++albumSeq, dir, title: `Broken text ${i}`, paths: [p1], encoding: "invalid-utf8" });
    manifest.albums.push({ id: ++albumSeq, dir, title: null, paths: [p2], encoding: "invalid-utf16-untaggable" });
  } else if (k === 6) {
    // path longer than 260 characters
    const deep = join(awk, ...Array.from({ length: 4 }, (_, j) => `Very long folder name number ${j} for testing Windows MAX_PATH handling in the scanner ${i}`));
    mkdirSync(deep, { recursive: true });
    const p = join(deep, "01 long path track with a long file name as well.flac");
    writeFile(p, flacFile(90, [["TITLE", "Long path track"], ["ARTIST", "Path Tester"], ["ALBUM", `Long Path ${i}`], ["ALBUMARTIST", "Path Tester"]], 0));
    manifest.albums.push({ id: ++albumSeq, dir: deep, title: `Long Path ${i}`, paths: [p], longPath: p.length });
  } else {
    const dir = root("Path Tester", `Filler ${i}`);
    mkdirSync(dir, { recursive: true });
    const p = join(dir, "01 filler.flac");
    writeFile(p, flacFile(120, [["TITLE", `Filler ${i}`], ["ARTIST", "Path Tester"], ["ALBUM", `Filler ${i}`], ["ALBUMARTIST", "Path Tester"], ["DATE", "2001"]], 0));
    manifest.albums.push({ id: ++albumSeq, dir, title: `Filler ${i}`, paths: [p] });
  }
}

// ---------- S-08: a folder that will be made unreadable with --lock ----------
mkdirSync(LOCKED, { recursive: true });
writeFileSync(join(LOCKED, "01 locked.flac"), flacFile(60, [["TITLE", "Locked"], ["ARTIST", "Lock Tester"], ["ALBUM", "Locked"]], 0));

manifest.files = written;
manifest.expected = {
  tracks: manifest.albums.reduce((n, a) => n + a.paths.length, 0),
  albums: manifest.albums.length,
  unsupported: manifest.unsupported.length,
  ignored: manifest.ignored.length,
};
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest));
console.log(`\nwrote ${written} files to ${OUT}`);
console.log(JSON.stringify(manifest.expected));
