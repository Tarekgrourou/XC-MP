// Fails the build on style values that bypass the tokens (CLAUDE.md § Design source of truth):
//   - raw hex / rgb() / hsl() colors
//   - var() with a fallback
//   - px values outside the token scales (tokens.json primitives, density, layout.tokens.json, borderWidth)
//   - literal ms durations (motion uses the duration tokens)
//   - new shadows: a box-shadow with a non-zero literal length (rings built from var() are fine)
// Breakpoints may appear only in BREAKPOINT_FILE, because var() does not work in media queries.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(root, "src");
const BREAKPOINT_FILE = "src/shell/breakpoints.ts";
const GENERATED = new Set([
  "src/styles/tokens.css",
  "src/styles/fonts.css",
  "src/styles/token-names.ts",
  "src/ui/icon-names.ts",
]);

// ---- allowed px values, read from the token sources ----
const tokens = JSON.parse(readFileSync(resolve(root, "docs/design/design-system/tokens.json"), "utf8"));
const layout = JSON.parse(readFileSync(resolve(root, "src/styles/layout.tokens.json"), "utf8"));
const allowedPx = new Set(["0"]);
const collect = (node) => {
  if (typeof node === "string") {
    for (const m of node.matchAll(/(\d+(?:\.\d+)?)px/g)) allowedPx.add(m[1]);
  } else if (node && typeof node === "object") {
    if ("$value" in node) collect(node.$value);
    else for (const [k, v] of Object.entries(node)) if (!k.startsWith("$")) collect(v);
  }
};
const P = tokens.primitive;
for (const g of ["space", "radius", "borderWidth", "size", "fontSize", "lineHeight"]) collect(P[g]);
collect(tokens.density);
collect(layout.layout);

// ---- scan ----
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = resolve(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if ([".css", ".ts", ".tsx"].includes(extname(p))) files.push(p);
  }
};
walk(SRC);

const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:])\/\/.*$/gm, (m, p) => p + " ".repeat(m.length - p.length));

const problems = [];
for (const file of files) {
  const rel = relative(root, file).replace(/\\/g, "/");
  if (GENERATED.has(rel) || rel === BREAKPOINT_FILE) continue;
  const lines = stripComments(readFileSync(file, "utf8")).split("\n");
  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    for (const m of line.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
      // skip id references such as href="#xc-play"
      if (!/[g-zG-Z]/.test(line.slice(m.index + 1, m.index + 10).split(/[^\w-]/)[0])) problems.push(`${at}  raw hex ${m[0]}`);
    }
    if (/\b(rgba?|hsla?)\(/.test(line)) problems.push(`${at}  raw color function`);
    if (/var\(\s*--[\w-]+\s*,/.test(line)) problems.push(`${at}  var() with fallback`);
    for (const m of line.matchAll(/(?<![\w-])(-?\d*\.?\d+)px\b/g)) {
      const n = m[1].replace(/^-/, "").replace(/^\./, "0.");
      if (!allowedPx.has(n)) problems.push(`${at}  off-scale ${m[0]}`);
    }
    for (const m of line.matchAll(/(?<![\w-])\d*\.?\d+m?s\b/g)) {
      if (/^\d*\.?\d+(ms|s)$/.test(m[0]) && !/^0m?s$/.test(m[0])) problems.push(`${at}  literal duration ${m[0]}`);
    }
    const shadow = line.match(/(box-shadow|boxShadow)\s*:\s*(.*)$/);
    if (shadow) {
      const literal = shadow[2].replace(/var\([^)]*\)/g, "").match(/(?<![\w-])\d*\.?\d+(px|rem|em)?\b/g) ?? [];
      if (literal.some((x) => Number.parseFloat(x) !== 0)) problems.push(`${at}  new shadow (use an elevation token)`);
    }
  });
}

if (problems.length) {
  console.error(`check-styles: ${problems.length} problem(s)\n` + problems.join("\n"));
  process.exit(1);
}
console.log(`check-styles: ok (${files.length} files, ${allowedPx.size} allowed px values)`);
