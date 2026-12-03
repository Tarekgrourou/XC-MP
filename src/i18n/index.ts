// String catalogue. Every user-facing string goes through `t()` (English, Arabic). Entries are plain strings with
// {placeholders}, or plural forms keyed by Intl.PluralRules categories with the count in {n}. Numbers in {n} and
// num() follow the Digits setting (Arabic interface only); times, sizes and technical values stay Western
// (format.ts passes them as strings).
import { createElement, Fragment, type ReactNode } from "react";
import { en, type Plural } from "./en";
import { ar } from "./ar";

export type MessageKey = keyof typeof en;
/** Translations may leave keys out: English is the fallback. */
type Translation = Partial<Record<MessageKey, string | Plural>>;
type Vars = Record<string, string | number>;

const catalogues: Record<string, Translation> = { en, ar };
let lang = "en";
let forced: string | null = null;
let arabicDigits = false;
let dateOrder: "dmy" | "mdy" | "iso" = "dmy";

/** Adds a catalogue (Arabic; the bench pseudo-locale). */
export function registerCatalogue(l: string, c: Translation) {
  catalogues[l] = c;
}

/** Forces a language over the prefs (bench pseudo-locale). */
export function setLanguage(l: string) {
  forced = l;
  configureLocale(l, arabicDigits ? "arabic" : "western", dateOrder);
}

/** Called by applyPrefs: interface language, digits and date order. */
export function configureLocale(l: string, digits: "western" | "arabic", dates: "dmy" | "mdy" | "iso") {
  const want = forced ?? l;
  lang = catalogues[want] ? want : "en";
  arabicDigits = lang === "ar" && digits === "arabic";
  dateOrder = dates;
  numberFmt = new Intl.NumberFormat(arabicDigits ? "ar-u-nu-arab" : "en");
}
/** Current locale state, for format.ts. */
export const locale = () => ({ lang, arabicDigits, dateOrder });

const plural = new Map<string, Intl.PluralRules>();
const rules = (l: string) => plural.get(l) ?? plural.set(l, new Intl.PluralRules(l)).get(l)!;
let numberFmt = new Intl.NumberFormat("en");

/** Format a count for display (thousands separators; Arabic-Indic digits when the setting asks for them). */
export const num = (n: number) => numberFmt.format(n);

/** Joins items for labels and sentences with the language's list separator (", " / "، "). */
export const list = (items: string[]) => items.filter(Boolean).join(t("sep.list"));

/** t() with React nodes in placeholders: metadata keeps its own dir="auto" span inside a translated sentence. */
export function tx(key: MessageKey, vars: Record<string, ReactNode>): ReactNode[] {
  const plain: Vars = {};
  for (const [k, v] of Object.entries(vars)) if (typeof v === "string" || typeof v === "number") plain[k] = v;
  const text = t(key, plain); // node placeholders stay as {name}
  return text.split(/(\{\w+\})/).map((part, i) => {
    const m = /^\{(\w+)\}$/.exec(part);
    return m && m[1] in vars ? createElement(Fragment, { key: i }, vars[m[1]]) : part;
  });
}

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
