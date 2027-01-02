// The ground of Ambient (1.5 CR-58): one small copy of the cover, blurred once per song, under a dark layer that is as
// strong as the text needs. Everything ends up in one small canvas; the page only scales it up.
export const GROUND_W = 192;
export const GROUND_H = 108;
/** WCAG says 4.5; the rest is room for rounding and for the scaling */
export const TARGET = 4.8;
const LIGHTEST_VEIL = 0.55;

const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const luminance = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The weakest dark layer under which the text reads on every pixel. */
export function veilFor(px: ArrayLike<number>, veil: readonly number[], text: number): number {
  let [r, g, b, top] = [0, 0, 0, -1];
  for (let i = 0; i < px.length; i += 4) {
    const l = luminance(px[i], px[i + 1], px[i + 2]);
    if (l > top) [r, g, b, top] = [px[i], px[i + 1], px[i + 2], l];
  }
  const mix = (c: number, v: number, a: number) => c * (1 - a) + v * a;
  let a = LIGHTEST_VEIL;
  while (a < 1 && contrast(text, luminance(mix(r, veil[0], a), mix(g, veil[1], a), mix(b, veil[2], a))) < TARGET) a += 0.01;
  return Math.min(1, a);
}

const channels = (color: string) => (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

/** `text`: the colour of the weakest text, `veil`: of the dark layer (both as the browser computes them). */
export function makeGround(img: HTMLImageElement, veil: string, text: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = GROUND_W;
  c.height = GROUND_H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  // drawn past the edges, so the blur has something to take there
  const side = GROUND_W * 1.2;
  g.filter = `blur(${Math.round(GROUND_W / 14)}px) saturate(1.3)`; // in the small canvas
  g.drawImage(img, (GROUND_W - side) / 2, (GROUND_H - side) / 2, side, side);
  g.filter = "none";
  const v = channels(veil);
  g.fillStyle = veil;
  g.globalAlpha = veilFor(g.getImageData(0, 0, GROUND_W, GROUND_H).data, v, luminance(...(channels(text) as [number, number, number])));
  g.fillRect(0, 0, GROUND_W, GROUND_H);
  // darker towards the edges, as drawn
  const edge = g.createRadialGradient(GROUND_W / 2, GROUND_H / 2, GROUND_H / 3, GROUND_W / 2, GROUND_H / 2, GROUND_W / 1.6);
  edge.addColorStop(0, "transparent");
  edge.addColorStop(1, veil);
  g.globalAlpha = 0.7;
  g.fillStyle = edge;
  g.fillRect(0, 0, GROUND_W, GROUND_H);
  return c;
}
