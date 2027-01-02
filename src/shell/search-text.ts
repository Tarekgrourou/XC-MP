// Text rules of the search (1.4 CR-47, CR-48): compare without case or accents, rank names as Rust does
// (`Library::search`), and the list of recent searches.
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 0 the name starts with the query · 1 a word does · 2 it is somewhere in it · -1 no match. Both folded. */
export function rankName(name: string, q: string): number {
  if (name.startsWith(q)) return 0;
  if (name.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) return 1;
  return name.includes(q) ? 2 : -1;
}

export const RECENT_MAX = 8;
const same = (a: string, b: string) => fold(a) === fold(b);

/** `q` on top; the same search saved before goes, as last typed wins. */
export function addRecent(list: readonly string[], q: string): string[] {
  const text = q.trim();
  return text ? [text, ...list.filter((x) => !same(x, text))].slice(0, RECENT_MAX) : [...list];
}

/** What was saved on disk, made safe. */
export const cleanRecent = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").reduceRight<string[]>((list, x) => addRecent(list, x), []) : [];
