// String catalogue. Every user-facing string in new code goes through `t()` (English now; Arabic arrives in 5E).
// Entries are plain strings with {placeholders}, or plural forms keyed by Intl.PluralRules categories with
// the count in {n}. Numbers are formatted with Western digits until the digits setting lands (5E).
import { en, type Plural } from "./en";

export type MessageKey = keyof typeof en;
/** Translations may leave keys out: English is the fallback. */
type Translation = Partial<Record<MessageKey, string | Plural>>;
type Vars = Record<string, string | number>;

const catalogues: Record<string, Translation> = { en };
let lang = "en";

/** Called when the interface language changes (prefs). */
export function setLanguage(l: string) {
  lang = catalogues[l] ? l : "en";
}

const plural = new Map<string, Intl.PluralRules>();
const rules = (l: string) => plural.get(l) ?? plural.set(l, new Intl.PluralRules(l)).get(l)!;
const numberFmt = new Intl.NumberFormat("en");

/** Format a number for display (thousands separators; Western digits). */
export const num = (n: number) => numberFmt.format(n);

export function t(key: MessageKey, vars?: Vars): string {
  const entry: string | Plural = catalogues[lang]?.[key] ?? en[key];
  let text: string;
  if (typeof entry === "string") {
    text = entry;
  } else {
    const n = Number(vars?.n ?? 0);
    const cat = rules(lang).select(n) as keyof Plural;
    text = entry[cat] ?? entry.other;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return v === undefined ? `{${k}}` : typeof v === "number" ? num(v) : v;
  });
}
