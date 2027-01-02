// Display formatting for metadata values (sizes, rates, dates). Units come from the catalogue.
// Sizes, rates and bit depths are technical values: always Western digits (passed to t() as strings).
// Dates follow Settings › Language & region: order (day month year, month day year, ISO) and digits.
import { list, locale, t } from "./index";

/** A name, a quality or a version inside a sentence keeps its own direction (what <bdi> does, for plain strings). */
export const isolate = (s: string) => `\u2068${s}\u2069`;

const dec1 = new Intl.NumberFormat("en", { maximumFractionDigits: 1, useGrouping: false });
const west = (n: number) => String(n);

export function formatSize(bytes: number): string {
  if (bytes < 1024) return t("unit.bytes", { n: west(bytes) });
  if (bytes < 1024 ** 2) return t("unit.kb", { n: dec1.format(bytes / 1024) });
  if (bytes < 1024 ** 3) return t("unit.mb", { n: dec1.format(bytes / 1024 ** 2) });
  return t("unit.gb", { n: dec1.format(bytes / 1024 ** 3) });
}
export const formatKbps = (kbps: number) => t("unit.kbps", { n: west(kbps) });
export const formatKhz = (hz: number) => t("unit.khz", { n: dec1.format(hz / 1000) });
export const formatBits = (bits: number) => t("unit.bits", { n: west(bits) });

/** Track and list time, 3:49 or 1:02:03: always Western digits, read left to right. */
export function formatTime(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

// Formatters are cached per locale state (lang · digits · order); the app remounts when these change.
const cache = new Map<string, { parts: Intl.DateTimeFormat; iso: Intl.NumberFormat; time: Intl.DateTimeFormat }>();
function fmts() {
  const { lang, arabicDigits } = locale();
  const key = `${lang}|${arabicDigits}`;
  let f = cache.get(key);
  if (!f) {
    const tag = lang === "ar" ? (arabicDigits ? "ar-u-nu-arab" : "ar-u-nu-latn") : "en-US";
    f = {
      parts: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric" }),
      iso: new Intl.NumberFormat(arabicDigits ? "ar-u-nu-arab" : "en", { useGrouping: false }),
      // times stay Western in both languages
      time: new Intl.DateTimeFormat(lang === "ar" ? "ar-u-nu-latn" : "en-US", { hour: "numeric", minute: "2-digit" }),
    };
    cache.set(key, f);
  }
  return f;
}

/** A date in the chosen order. `order` overrides the setting (the Date format menu shows each option). */
export function formatDate(ms: number, order = locale().dateOrder): string {
  const f = fmts();
  const d = new Date(ms);
  if (order === "iso") {
    const pad = (n: number, w: number) => f.iso.format(n).padStart(w, f.iso.format(0));
    return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
  }
  const p = Object.fromEntries(f.parts.formatToParts(d).map((x) => [x.type, x.value]));
  return order === "dmy" ? `${p.day} ${p.month} ${p.year}` : `${p.month} ${p.day}${t("sep.list").trimEnd()} ${p.year}`;
}
export const formatDateTime = (ms: number) => list([formatDate(ms), fmts().time.format(ms)]);
/** The Ambient clock: "10:04", in Windows' 12 or 24 hours, without AM / PM, always Western digits. */
export const formatWallClock = (d: Date, h24: boolean) => `${h24 ? String(d.getHours()).padStart(2, "0") : d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
/** "Saturday, January 2" */
export function formatToday(d: Date): string {
  const { lang, arabicDigits } = locale();
  return new Intl.DateTimeFormat(lang === "ar" ? (arabicDigits ? "ar-u-nu-arab" : "ar-u-nu-latn") : "en-US", { weekday: "long", month: "long", day: "numeric" }).format(d);
}
/** Clock time (always Western digits), e.g. "1:12 PM". */
export const formatClock = (ms: number) => fmts().time.format(ms);
