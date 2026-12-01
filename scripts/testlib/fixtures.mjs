// Stage 4 gate-test fixtures (playback engine).
//   gapless/  continuous 440 Hz sine (44.1 kHz, 16-bit stereo) split into two files at a sample that is not
//             on a FLAC block boundary; FLAC pair, WAV pair, and the unsplit reference WAV
//   seek/     long-10h.flac: 10 hours, block size 256, every block a CONSTANT value that encodes its own block
//             index, so the decoded audio itself tells where a seek landed (±1 block = 5.8 ms)
//             long-2h.mp3: 2 hours of silent CBR MPEG-1 Layer III (seek stability / position on MP3)
//
// Usage: node scripts/testlib/fixtures.mjs D:\XCMP-Fixtures
import { existsSync, mkdirSync, rmSync, writeFileSync, openSync, writeSync, closeSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2];
if (!OUT) throw new Error("usage: fixtures.mjs <outDir>");
const MARKER = join(OUT, ".xcmp-fixtures");
if (existsSync(OUT)) {
  if (!existsSync(MARKER)) throw new Error(`${OUT} exists and has no .xcmp-fixtures marker. Refusing to touch it.`);
  rmSync(OUT, { recursive: true, force: true });
}
mkdirSync(join(OUT, "gapless"), { recursive: true });
mkdirSync(join(OUT, "seek"), { recursive: true });
writeFileSync(MARKER, "xcmp stage 4 fixtures\n");

// ---------- bytes ----------
const crc8 = (buf) => {
  let c = 0;
  for (const b of buf) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
};
const CRC16 = new Uint16Array(256).map((_, n) => {
  let c = n << 8;
  for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff;
  return c;
});
const crc16 = (buf) => {
  let c = 0;
  for (const b of buf) c = ((c << 8) & 0xffff) ^ CRC16[((c >> 8) ^ b) & 0xff];
  return c;
};
const utf8num = (n) => {
  if (n < 0x80) return [n];
  if (n < 0x800) return [0xc0 | (n >> 6), 0x80 | (n & 0x3f)];
  if (n < 0x10000) return [0xe0 | (n >> 12), 0x80 | ((n >> 6) & 0x3f), 0x80 | (n & 0x3f)];
  if (n < 0x200000) return [0xf0 | (n >> 18), 0x80 | ((n >> 12) & 0x3f), 0x80 | ((n >> 6) & 0x3f), 0x80 | (n & 0x3f)];
  return [0xf8 | (n >> 24), 0x80 | ((n >> 18) & 0x3f), 0x80 | ((n >> 12) & 0x3f), 0x80 | ((n >> 6) & 0x3f), 0x80 | (n & 0x3f)];
};

// ---------- FLAC (44.1 kHz, 16-bit, stereo) ----------
const RATE = 44100;
function streaminfo(blockMin, blockMax, total, frameMin = 0, frameMax = 0) {
  const b = Buffer.alloc(34);
  b.writeUInt16BE(blockMin, 0);
  b.writeUInt16BE(blockMax, 2);
  // min / max frame size in bytes (24-bit each); 0 = unknown. Symphonia's frame sync needs the real
  // maximum when frames are large (verbatim frames here are ~16 KB).
  b.writeUIntBE(frameMin, 4, 3);
  b.writeUIntBE(frameMax, 7, 3);
  b.writeBigUInt64BE((BigInt(RATE) << 44n) | (1n << 41n) | (15n << 36n) | BigInt(total), 10);
  return Buffer.concat([Buffer.from([0x80, 0, 0, 34]), b]); // last metadata block, type STREAMINFO
}
/** Frame header with an explicit 16-bit block size (code 0111) so any block length works. */
function frameHeader(num, blockSize) {
  const h = [0xff, 0xf8, (0b0111 << 4) | 0b1001, (0b0001 << 4) | (0b100 << 1), ...utf8num(num), ((blockSize - 1) >> 8) & 0xff, (blockSize - 1) & 0xff];
  h.push(crc8(Buffer.from(h)));
  return h;
}
function withCrc(body) {
  const c = crc16(body);
  return Buffer.concat([body, Buffer.from([c >> 8, c & 0xff])]);
}
/** VERBATIM subframes: raw 16-bit samples, so any waveform round-trips exactly. */
function verbatimFrame(num, left, right) {
  const n = left.length;
  const body = Buffer.alloc(n * 4 + 2);
  let o = 0;
  body[o++] = 0b00000010; // pad 0, type 000001 VERBATIM, no wasted bits
  for (let i = 0; i < n; i++, o += 2) body.writeInt16BE(left[i], o);
  body[o++] = 0b00000010;
  for (let i = 0; i < n; i++, o += 2) body.writeInt16BE(right[i], o);
  return withCrc(Buffer.concat([Buffer.from(frameHeader(num, n)), body]));
}
function constantFrame(num, blockSize, value) {
  const v = [(value >> 8) & 0xff, value & 0xff];
  return withCrc(Buffer.from([...frameHeader(num, blockSize), 0, ...v, 0, ...v]));
}
function flacFromSamples(samples, block = 4096) {
  const frames = [];
  for (let i = 0, f = 0; i < samples.length; i += block, f++) {
    const s = samples.subarray(i, i + block);
    frames.push(verbatimFrame(f, s, s));
  }
  const sizes = frames.map((f) => f.length);
  // fixed-blocksize stream: STREAMINFO min = max block size (the shorter last block doesn't count)
  return Buffer.concat([Buffer.from("fLaC"), streaminfo(block, block, samples.length, Math.min(...sizes), Math.max(...sizes)), ...frames]);
}

// ---------- WAV ----------
function wav(samples) {
  const data = Buffer.alloc(samples.length * 4);
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(samples[i], i * 4);
    data.writeInt16LE(samples[i], i * 4 + 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// ---------- gapless: 20 s continuous sine, split mid-block ----------
const TOTAL = 20 * RATE;
const SPLIT = 220_513; // not a multiple of 4096 (or of 1152)
const sine = new Int16Array(TOTAL);
for (let i = 0; i < TOTAL; i++) sine[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / RATE) * 16383);
writeFileSync(join(OUT, "gapless", "sine-a.flac"), flacFromSamples(sine.subarray(0, SPLIT)));
writeFileSync(join(OUT, "gapless", "sine-b.flac"), flacFromSamples(sine.subarray(SPLIT)));
writeFileSync(join(OUT, "gapless", "sine-a.wav"), wav(sine.subarray(0, SPLIT)));
writeFileSync(join(OUT, "gapless", "sine-b.wav"), wav(sine.subarray(SPLIT)));
writeFileSync(join(OUT, "gapless", "sine-whole.wav"), wav(sine));
writeFileSync(join(OUT, "gapless", "split.json"), JSON.stringify({ rate: RATE, total: TOTAL, split: SPLIT, freq: 440, amplitude: 16383 }));

// ---------- seek: 10-hour FLAC, block index encoded in the sample value ----------
const BLOCK = 256;
const LONG = 10 * 3600 * RATE;
const blocks = Math.ceil(LONG / BLOCK);
{
  const fd = openSync(join(OUT, "seek", "long-10h.flac"), "w");
  writeSync(fd, Buffer.concat([Buffer.from("fLaC"), streaminfo(BLOCK, BLOCK, blocks * BLOCK)]));
  const chunk = [];
  for (let f = 0; f < blocks; f++) {
    // value = (block index mod 32,000) − 16,000: decodes back to the block index modulo 32,000 (≈ 3 min windows)
    chunk.push(constantFrame(f, BLOCK, ((f % 32000) - 16000) & 0xffff));
    if (chunk.length === 50_000) writeSync(fd, Buffer.concat(chunk.splice(0)));
  }
  if (chunk.length) writeSync(fd, Buffer.concat(chunk));
  closeSync(fd);
}

// ---------- seek: 2-hour silent CBR MP3 ----------
{
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0xc0]);
  const frames = Math.round((2 * 3600 * RATE) / 1152);
  const fd = openSync(join(OUT, "seek", "long-2h.mp3"), "w");
  const batch = Buffer.concat(Array.from({ length: 10_000 }, () => frame));
  for (let left = frames; left > 0; left -= 10_000) writeSync(fd, left >= 10_000 ? batch : batch.subarray(0, left * 417));
  closeSync(fd);
}
writeFileSync(join(OUT, "seek", "long.json"), JSON.stringify({ flac: { rate: RATE, block: BLOCK, blocks, frames: blocks * BLOCK, modulo: 32000, offset: -16000 }, mp3: { seconds: 7200 } }));
console.log(`fixtures written to ${OUT}`);
