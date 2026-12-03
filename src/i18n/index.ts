// String catalogue. Every user-facing string in new code goes through `t()` (English now; Arabic arrives in 5E).
// Entries are plain strings with {placeholders}, or plural forms keyed by Intl.PluralRules categories with
// the count in {n}. Numbers are formatted with Western digits until the digits setting lands (5E).
import { createElement, Fragment, type ReactNode } from "react";
import { en, type Plural } from "./en";

export type MessageKey = keyof typeof en;
/** Translations may leave keys out: English is the fallback. */
type Translation = Partial<Record<MessageKey, string | Plural>>;
type Vars = Record<string, string | number>;

const catalogues: Record<string, Translation> = { en };
let lang = "en";

/** Adds a catalogue (Arabic; the bench pseudo-locale). */
export function registerCatalogue(l: string, c: Translation) {
  catalogues[l] = c;
}

/** Called when the interface language changes (prefs). */
export function setLanguage(l: string) {
  lang = catalogues[l] ? l : "en";
}

const plural = new Map<string, Intl.PluralRules>();
const rules = (l: string) => plural.get(l) ?? plural.set(l, new Intl.PluralRules(l)).get(l)!;
const numberFmt = new Intl.NumberFormat("en");

/** Format a number for display (thousands separators; Western digits). */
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
