// Time tokens read from CSS custom properties. The release build minifies CSS, so `3000ms` arrives as `3s` and
// `100ms` as `.1s`: always parse the unit.
export function cssMs(name: string, fallback = 0): number {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = Number.parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n;
}
