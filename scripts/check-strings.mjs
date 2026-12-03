// Fails the build on user-facing text that bypasses the string catalogue (every UI string goes through t(), so the
// Arabic catalogue covers it). Checks .tsx / .ts under src/ for:
//   - JSX text with letters:            <span>Paused</span>
//   - literal user-facing attributes:   aria-label="Close"  title="…"  placeholder="…"  alt="…"  label="…"
//   - template literals in those:       aria-label={`Remove ${x} from the queue`}
//   - literal labels in object fields:  label: "Artists"   text: "…"   hint: "…"
// Metadata (titles, names) comes from the library and is never in the source. Skipped: dev tools, the mock data,
// generated files, the catalogue itself. A line ending in `// strings-ok: <reason>` is allowed (e.g. a brand name).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { extname, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const SRC = resolve(root, "src");
const SKIP_DIRS = ["src/dev", "src/mock", "src/i18n"];
const SKIP_FILES = new Set(["src/ui/icon-names.ts", "src/styles/token-names.ts", "src/library/generate.ts", "src/library/worker.ts"]);

const files = [];
const walk = (d) => {
  for (const n of readdirSync(d)) {
    const p = resolve(d, n);
    const rel = relative(root, p).replaceAll("\\", "/");
    if (SKIP_DIRS.some((s) => rel.startsWith(s))) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if ([".tsx", ".ts"].includes(extname(p)) && !SKIP_FILES.has(rel)) files.push(p);
  }
};
walk(SRC);

const ATTR = "(?:aria-label|aria-description|title|placeholder|alt|label)";
const rules = [
  // JSX text between tags: at least one word of 2+ letters, not inside {expression}
  { name: "jsx text", re: />\s*([^<>{}\n]*\b[A-Za-z]{2,}[^<>{}\n]*?)\s*</g, tsxOnly: true },
  { name: "attribute", re: new RegExp(`\\s${ATTR}="([^"]*[A-Za-z]{2,}[^"]*)"`, "g"), tsxOnly: true },
  { name: "template attribute", re: new RegExp(`\\s${ATTR}=\\{\`((?:[^\`$]|\\$\\{[^}]*\\})*[A-Za-z]{2,}(?:[^\`$]|\\$\\{[^}]*\\})*)\`\\}`, "g"), tsxOnly: true },
  { name: "label field", re: /\b(?:label|text|hint|title|placeholder):\s*"([^"]*[A-Za-z]{2,}[^"]*)"/g, tsxOnly: false },
  // prose in ternaries, returns and arguments: "Resume", "Library up to date", `Scanning… ${pct}%`
  { name: "text literal", re: /["`]([A-Z][a-z’']+(?:[ …,:·%-][^"`]*)?)["`]/g, tsxOnly: false },
];

// Capitalized literals that are code, not text: key names, event and DOM values, ids.
const CODE_WORDS = new Set(["Escape", "Enter", "Home", "End", "Delete", "Backspace", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "PageUp", "PageDown", "ContextMenu", "Shift", "Control", "Alt", "Meta", "Space", "Promise", "Response", "Error", "Object", "Array", "Number",
  "String", "Boolean", "Map", "Set", "Date", "Math", "JSON", "Intl", "Uint8Array", "ArrayBuffer", "DataView", "Worker", "Event", "Element"]);

// Not user-facing even though it has letters: CSS / code fragments in JSX text (rare), keys and ids.
const benign = (s) => /^[\s·•…—–\-|/()]*$/.test(s) || /^&[a-z]+;$/.test(s.trim());

const problems = [];
const seen = new Set();
for (const f of files) {
  const rel = relative(root, f).replaceAll("\\", "/");
  const tsx = f.endsWith(".tsx");
  const lines = readFileSync(f, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/strings-ok\b/.test(line)) return;
    // JSX text that starts its own line (after a line ending in > or }): "  Paused · <span…" / "  System default"
    if (tsx) {
      const prev = (lines.slice(0, i).reverse().find((x) => x.trim()) ?? "").replace(/\/\/.*$/, "").trim();
      const lead = line.trim().split(/[<{]/)[0].trim();
      if (!/^(?:\/\/|\/\*|\*)/.test(lead) && /[>}]$/.test(prev) && !/=>\s*$|^\s*(?:\}|\)|return)/.test(prev) && /[A-Za-z]{2,}/.test(lead) && !/^[a-z][\w-]*$/.test(lead) &&
          !/[=;()&|?]|^(?:return|const|let|var|if|else|import|export|type|interface|case|default|function|await|async|for|while)\b/.test(lead) &&
          !/^(?:Ctrl|Alt|Shift|Del|F\d+)(?:\s|$)/.test(lead) && !benign(lead)) {
        const key = `${rel}:${i + 1}  ${lead}`;
        if (!seen.has(key)) (seen.add(key), problems.push(`${rel}:${i + 1}  jsx text (own line): ${lead.slice(0, 70)}`));
      }
    }
    const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
    if (/^\s*(\*|\/\*|import |export type|type |interface )/.test(code)) return;
    // prose around placeholders in template literals: `${title} by ${artist}`, `${a} of ${b}`, `${n}-bit`
    for (const m of code.matchAll(/`((?:[^`$]|\$\{[^}]*\})*\$\{(?:[^`$]|\$\{[^}]*\})*)`/g)) {
      const prose = m[1].replace(/\$\{[^}]*\}/g, "¤");
      if (/(?:className|key|id|aria-controls|querySelector|var\(--|cacheKey)\s*[=:(]?\s*\{?\s*$/.test(code.slice(0, m.index))) continue;
      if (/(?:^|[\s,¤-])[a-z]{2,}\b/.test(prose) && !/var\(--|px\b|%\)|\b(?:repeat|minmax|calc)\(|^[\w¤.:/#\[\]="()-]*$|^[a-z-]+ ¤$|^\[data-|^[a-z]+(?:-[a-z]+)*-¤$/.test(prose)) {
        const key = `${rel}:${i + 1}  ${m[1]}`;
        if (!seen.has(key)) (seen.add(key), problems.push(`${rel}:${i + 1}  template prose: ${m[1].slice(0, 70)}`));
      }
    }
    for (const r of rules) {
      if (r.tsxOnly && !tsx) continue;
      for (const m of code.matchAll(r.re)) {
        const text = m[1].replace(/\$\{[^}]*\}/g, "").trim();
        // the jsx-text rule also catches TypeScript generics and comparisons: require a real word outside ${}
        if (!/[A-Za-z]{2,}/.test(text) || benign(text)) continue;
        if (r.name === "jsx text") {
          const before = code[m.index - 1];
          // "=> Promise<…>", "a > b ? …", generics, member access, ternaries, camelCase identifiers: code, not text
          if (before === "=" || before === "-") continue;
          if (/[=;(){}&]|=>|\b(?:const|return|if|else|new)\b/.test(m[1])) continue;
          if (/\w\.\w|\?\s*$|^\s*:|\?\./.test(text) || /^[a-z]+[A-Z]\w*$/.test(text) || /^[a-z]+$/.test(text)) continue;
          if (/^[A-Z]+ \?$/.test(text)) continue;
        }
        // shortcut labels stay Latin in every language ("Ctrl ↵", "Alt ↑", "Del"); platform names
        if (/^(?:Ctrl|Alt|Shift|Del|F\d+)(?:\s|$)/.test(text) || text === "Windows") continue;
        if (r.name === "text literal" && (CODE_WORDS.has(text) || /^[A-Z][a-z]+[A-Z]/.test(text))) continue;
        // catalogue keys handed to t() later ("col.artist", "albums.sort.title")
        if ((r.name === "label field" || r.name === "attribute") && /^[a-z][\w-]*(\.[\w-]+)+$/.test(text)) continue;
        const key = `${rel}:${i + 1}  ${text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        problems.push(`${rel}:${i + 1}  ${r.name}: ${text.slice(0, 70)}`);
      }
    }
  });
}

// ---- catalogue parity: every English key in Arabic, no stale keys, plurals in all six Arabic categories,
// the same {placeholders} in every form ({n} may be left out where the word carries the number: one, two) ----
const { en } = await import("../src/i18n/en.ts");
const { ar } = await import("../src/i18n/ar.ts");
const AR_FORMS = ["zero", "one", "two", "few", "many", "other"];
const holders = (s) => new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
const forms = (v) => (typeof v === "string" ? { other: v } : v);
let pluralCount = 0;
for (const k of Object.keys(en)) {
  if (!(k in ar)) { problems.push(`ar.ts  missing key: ${k}`); continue; }
  const want = new Set(Object.values(forms(en[k])).flatMap((s) => [...holders(s)]));
  const a = ar[k];
  if (typeof a !== "string") {
    pluralCount++;
    for (const f of AR_FORMS) if (typeof a[f] !== "string" || !a[f].trim()) problems.push(`ar.ts  ${k}: plural form "${f}" missing or empty`);
  }
  for (const [f, s] of Object.entries(forms(a))) {
    const got = holders(s);
    for (const h of want) if (!got.has(h) && !(h === "n" && ["zero", "one", "two"].includes(f)) && !(typeof en[k] !== "string" && f === "zero"))
      problems.push(`ar.ts  ${k} [${f}]: placeholder {${h}} missing`);
    for (const h of got) if (!want.has(h)) problems.push(`ar.ts  ${k} [${f}]: unknown placeholder {${h}}`);
  }
}
for (const k of Object.keys(ar)) if (!(k in en)) problems.push(`ar.ts  key not in en.ts: ${k}`);

if (problems.length) {
  console.error(`check-strings: ${problems.length} hard-coded user-facing string(s). Use t() (src/i18n/en.ts):`);
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}
console.log(`check-strings: ok (${files.length} files; ar.ts ${Object.keys(ar).length} keys, ${pluralCount} plurals × 6 forms)`);
