// 1.2 CR-21 · T2 Now playing card: the picture Windows shows as the taskbar thumbnail (E8 screens 1–3), drawn on a
// canvas at the size the taskbar asks for. Everything is a proportion of the picture height h, so it keeps its
// layout at every size: padding 0.10h on every side and between cover and text, cover square 0.66h with radius
// 0.03h, vertically centred. Text: state line (PLAYING accent + bars · PAUSED · LOADING NEXT · CAN'T PLAY amber,
// caps), title semibold, artist (+ " · album" when the picture is wider than 1.9 : 1), a 3 px progress bar (ink
// playing, grey paused, striped loading, amber error) and the times (elapsed, −remaining). Type sizes are the E8
// call-outs at 100 % (picture 106 high) scaled with h. Colours are the app's tokens, read for the Windows taskbar
// theme (light / dark), not the app theme, so the card matches the frame around it. RTL mirrors the layout; the
// progress bar and times never mirror (README § RTL). Missing cover: the 1.1 letter tile (note glyph under 96 px).
import { coverLetter } from "../pages/albums/AlbumArt";
import { formatTime } from "../mock/library";

export type ThumbState = "playing" | "paused" | "loading" | "error" | "none";

export interface ThumbModel {
  state: ThumbState;
  title?: string;
  artist?: string;
  album?: string;
  posMs: number;
  durMs: number;
  /** the cover, already loaded (null: missing cover) */
  cover: CanvasImageSource | null;
  /** nothing playing: "Last: <title>" line */
  last?: string;
  rtl: boolean;
  labels: { playing: string; paused: string; loading: string; error: string; nothing: string };
}

/** The sprite glyphs the card draws (white masks tinted on draw). */
export interface ThumbGlyphs {
  note: CanvasImageSource | null;
  disc: CanvasImageSource | null;
}

/** E8 call-outs at 100 %: a 106 px high picture. */
const REF_H = 106;
const TYPE = { state: 9.5, title: 12.5, artist: 10.5, time: 9.5 };

/** Token colours for a theme, read from a hidden element carrying that theme (and the app's accent). */
export function thumbColors(light: boolean, accent: string) {
  const el = document.createElement("div");
  el.dataset.theme = light ? "light" : "dark";
  el.dataset.accent = accent;
  el.style.display = "none";
  document.body.append(el);
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const c = {
    bg: v("--surface-overlay"),
    raised: v("--surface-raised"),
    ink: v("--text-primary"),
    sec: v("--text-secondary"),
    muted: v("--text-muted"),
    line: v("--border-subtle"),
    accent: v("--accent"),
    warn: v("--status-warning"),
    font: getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim(),
  };
  el.remove();
  return c;
}
export type ThumbColors = ReturnType<typeof thumbColors>;

/** Text cut with an ellipsis to fit `max` px. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + "…").width <= max) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo).trimEnd() + "…";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** A glyph (white on transparent) tinted with `color`. */
function glyph(ctx: CanvasRenderingContext2D, img: CanvasImageSource | null, color: string, x: number, y: number, size: number) {
  if (!img) return;
  const c = document.createElement("canvas");
  c.width = c.height = Math.max(1, Math.round(size));
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(c, x, y, size, size);
}

/** Metadata keeps its own direction (dir="auto": the first strong character) but sits on the interface edge. */
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;
export function textDir(text: string): "rtl" | "ltr" | null {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return "rtl";
    if (LTR_CHAR.test(ch)) return "ltr";
  }
  return null;
}
function metaLine(ctx: CanvasRenderingContext2D, text: string, max: number, x: number, y: number, rtlUi: boolean) {
  ctx.direction = textDir(text) ?? (rtlUi ? "rtl" : "ltr");
  ctx.textAlign = rtlUi ? "right" : "left";
  ctx.fillText(fit(ctx, text, max), x, y);
}

/** Draws the card on `ctx` (w × h device px). Pure: the caller owns loading the cover and glyphs. */
export function drawThumb(ctx: CanvasRenderingContext2D, w: number, h: number, m: ThumbModel, col: ThumbColors, glyphs: ThumbGlyphs) {
  const s = h / REF_H;
  // whole pixels everywhere: half-pixel edges and glyph baselines are what make a small picture look soft
  const pad = Math.round(0.1 * h);
  const cover = Math.round(0.66 * h);
  const mirror = (x: number, width: number) => (m.rtl ? w - x - width : x);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = col.bg;
  ctx.fillRect(0, 0, w, h);

  // cover (or the mark when nothing plays, or the letter tile)
  const cy = Math.round((h - cover) / 2);
  const cx = mirror(pad, cover);
  ctx.save();
  roundRect(ctx, cx, cy, cover, cover, 0.03 * h);
  ctx.clip();
  if (m.state !== "none" && m.cover) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(m.cover, cx, cy, cover, cover);
  } else {
    ctx.fillStyle = col.raised;
    ctx.fillRect(cx, cy, cover, cover);
    const letter = m.state === "none" ? null : coverLetter(m.album ?? m.title);
    if (letter && cover >= 96) {
      ctx.fillStyle = col.muted;
      ctx.font = `600 ${Math.round(cover * 0.42)}px ${col.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, cx + cover / 2, cy + cover / 2);
    } else {
      const g = cover * (m.state === "none" ? 0.4 : cover >= 48 ? 0.34 : 0.4);
      glyph(ctx, m.state === "none" ? glyphs.disc : glyphs.note, col.muted, cx + (cover - g) / 2, cy + (cover - g) / 2, g);
    }
  }
  ctx.restore();

  // text column
  const tx = pad + cover + pad;
  const tw = Math.max(0, w - tx - pad);
  const x0 = mirror(tx, tw);
  const start = m.rtl ? x0 + tw : x0;
  ctx.direction = m.rtl ? "rtl" : "ltr";
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";

  const stateSize = Math.round(TYPE.state * s);
  const titleSize = Math.round(TYPE.title * s);
  const artistSize = Math.round(TYPE.artist * s);
  const timeSize = Math.round(TYPE.time * s);
  const bar = Math.max(2, Math.round(3 * s));
  const gapS = Math.round(3 * s);
  const gapL = Math.round(6 * s);
  const lh = (size: number) => Math.round(size * 1.3);
  const lines = m.state === "none" ? lh(stateSize) + lh(titleSize) + lh(artistSize) : lh(stateSize) + lh(titleSize) + lh(artistSize) + gapL + bar + gapS + lh(timeSize);
  let y = Math.round((h - lines) / 2);

  // state line
  const stateText = { playing: m.labels.playing, paused: m.labels.paused, loading: m.labels.loading, error: m.labels.error, none: "" }[m.state];
  if (stateText) {
    const color = m.state === "playing" ? col.accent : m.state === "error" ? col.warn : col.sec;
    ctx.fillStyle = color;
    ctx.font = `600 ${stateSize}px ${col.font}`;
    let sx = start;
    if (m.state === "playing") {
      // three still bars (the live bars, frozen in a picture)
      const bw = Math.max(1, stateSize * 0.16);
      const heights = [0.55, 1, 0.75];
      const bx = m.rtl ? start - bw * 5 : start;
      heights.forEach((k, i) => ctx.fillRect(bx + i * bw * 2, y + stateSize * (1.05 - k * 0.85), bw, stateSize * k * 0.85));
      sx = m.rtl ? start - bw * 5 - stateSize * 0.45 : start + bw * 5 + stateSize * 0.45;
    }
    const caps = stateText.toLocaleUpperCase();
    ctx.letterSpacing = `${(0.06 * stateSize).toFixed(2)}px`;
    ctx.fillText(fit(ctx, caps, tw - Math.abs(sx - start)), sx, y + stateSize);
    ctx.letterSpacing = "0px";
  }
  y += lh(stateSize);

  // title, artist (· album)
  const title = m.state === "none" ? m.labels.nothing : (m.title ?? "");
  ctx.fillStyle = m.state === "error" ? col.muted : col.ink;
  ctx.font = `600 ${titleSize}px ${col.font}`;
  metaLine(ctx, title, tw, start, y + titleSize, m.rtl);
  y += lh(titleSize);
  const sub = m.state === "none" ? (m.last ?? "") : [m.artist, w > 1.9 * h ? m.album : undefined].filter(Boolean).join(" · ");
  ctx.fillStyle = col.sec;
  ctx.font = `400 ${artistSize}px ${col.font}`;
  metaLine(ctx, sub, tw, start, y + artistSize, m.rtl);
  y += lh(artistSize);
  if (m.state === "none") return;

  // progress (never mirrors)
  y += gapL;
  ctx.direction = "ltr";
  roundRect(ctx, x0, y, tw, bar, bar / 2);
  ctx.fillStyle = col.line;
  ctx.fill();
  const frac = m.durMs > 0 ? Math.min(1, Math.max(0, m.posMs / m.durMs)) : 0;
  if (m.state === "loading") {
    ctx.save();
    roundRect(ctx, x0, y, tw, bar, bar / 2);
    ctx.clip();
    ctx.fillStyle = col.muted;
    const step = 6 * s;
    for (let x = x0 - bar; x < x0 + tw; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, y + bar);
      ctx.lineTo(x + bar, y);
      ctx.lineTo(x + bar + step / 2, y);
      ctx.lineTo(x + step / 2, y + bar);
      ctx.fill();
    }
    ctx.restore();
  } else if (frac > 0 || m.state === "error") {
    roundRect(ctx, x0, y, m.state === "error" ? tw : Math.max(bar, tw * frac), bar, bar / 2);
    ctx.fillStyle = m.state === "error" ? col.warn : m.state === "paused" ? col.muted : col.ink;
    ctx.fill();
  }
  y += bar + gapS;

  // times: elapsed left, −remaining right
  ctx.fillStyle = col.muted;
  ctx.font = `400 ${timeSize}px ${col.font}`;
  ctx.textAlign = "left";
  ctx.fillText(formatTime(m.posMs / 1000), x0, y + timeSize);
  ctx.textAlign = "right";
  ctx.fillText(`−${formatTime(Math.max(0, m.durMs - m.posMs) / 1000)}`, x0 + tw, y + timeSize);
}

/** A sprite symbol as a white image at `px` (for the canvas). */
export async function spriteImage(name: string, px: number, color = "white"): Promise<HTMLImageElement | null> {
  const sym = document.getElementById(`xc-${name}`);
  if (!sym) return null;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${sym.getAttribute("viewBox") ?? "0 0 24 24"}" color="${color}">${sym.innerHTML}</svg>`;
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}
