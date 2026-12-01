// Generates src/styles/tokens.css from the frozen design tokens.
// Sources: docs/design/design-system/tokens.json (authority) + src/styles/layout.tokens.json (shell gap, see CHANGELOG).
// Every value in the output comes from those files; this script only maps names and resolves references.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(resolve(root, "docs/design/design-system/tokens.json"), "utf8"));
const layout = JSON.parse(readFileSync(resolve(root, "src/styles/layout.tokens.json"), "utf8"));
const OUT = resolve(root, "src/styles/tokens.css");

const P = tokens.primitive;
const fail = (msg) => { console.error(`build-tokens: ${msg}`); process.exit(1); };
const entries = (group) => Object.entries(group).filter(([k]) => !k.startsWith("$"));
const cssName = (s) => s.replace(/\./g, "-").replace(/[^a-zA-Z0-9-_]/g, "_");
const decl = (name, value) => `  --${name}: ${value};`;

// ---------- primitives ----------
const primitive = [];
const simple = (group, prefix = "") => {
  for (const [k, v] of entries(group)) primitive.push(decl(prefix + cssName(k), v.$value));
};
simple(P.space);
simple(P.radius);
simple(P.borderWidth); // border-1, border-1_5, border-2
for (const [k, v] of entries(P.opacity)) primitive.push(decl(k, v.$value));
simple(P.duration);
simple(P.easing);
for (const [k, v] of entries(P.fontWeight)) primitive.push(decl(`weight-${k}`, v.$value));
for (const sub of ["control", "icon", "artwork"]) {
  for (const [k, v] of entries(P.size[sub])) {
    // A few artwork values are prose ("≥152 fluid", "128"); keep the number, in px.
    const n = String(v.$value).match(/\d+(\.\d+)?/);
    if (!n) fail(`size.${sub}.${k} has no number`);
    primitive.push(decl(k, `${n[0]}px`));
  }
}
for (const [k, v] of entries(layout.layout)) primitive.push(decl(k, v.$value));

// ---------- typography ----------
const typeVars = [];
const typeClasses = [];
let fontFamily;
for (const [role, t] of entries(tokens.typography)) {
  const v = t.$value;
  fontFamily ??= v.fontFamily;
  if (v.fontFamily !== fontFamily) fail(`typography.${role} uses a different family`);
  typeVars.push(
    decl(`type-${role}-size`, v.fontSize),
    decl(`type-${role}-line`, v.lineHeight),
    decl(`type-${role}-weight`, v.fontWeight),
    decl(`type-${role}-tracking`, v.letterSpacing ?? "normal"),
    decl(`type-${role}-transform`, v.textTransform ?? "none"),
    decl(`type-${role}-numeric`, v.fontVariantNumeric ?? "normal"),
  );
  typeClasses.push(
    `.t-${role} {\n  font-size: var(--type-${role}-size);\n  line-height: var(--type-${role}-line);\n` +
      `  font-weight: var(--type-${role}-weight);\n  letter-spacing: var(--type-${role}-tracking);\n` +
      `  text-transform: var(--type-${role}-transform);\n  font-variant-numeric: var(--type-${role}-numeric);\n}`,
  );
}
// README § RTL: Plex Sans Arabic at the same sizes. In LTR it is a fallback so Arabic metadata
// renders in Plex Arabic; in Arabic UI it leads.
const [latin, ...rest] = fontFamily.split(",").map((s) => s.trim());
const arabic = "'IBM Plex Sans Arabic'";
typeVars.unshift(decl("font-sans", [latin, arabic, ...rest].join(", ")));
const arabicTypeVars = [decl("font-sans", [arabic, latin, ...rest].join(", "))];
// README § RTL: Arabic captions use no transform and 0 tracking.
for (const [role, t] of entries(tokens.typography)) {
  if (t.$value.textTransform && t.$value.textTransform !== "none") {
    arabicTypeVars.push(decl(`type-${role}-transform`, "none"), decl(`type-${role}-tracking`, "0"));
  }
}

// ---------- semantic themes ----------
const ref = (name) => `var(--${cssName(name)})`;
function semanticValue(theme, key, raw) {
  const v = String(raw).trim();
  if (/^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\(/.test(v)) return v;
  let m;
  if ((m = v.match(/^mix\(([\w.-]+),\s*([\w.-]+),\s*([\d.]+)\)$/))) {
    // mix(a, b, w): w is the weight of b (selected fill is mostly panel).
    const [, a, b, w] = m;
    const bTok = b === "panel" ? "surface.panel" : b;
    const aPct = Math.round((1 - Number(w)) * 100);
    return `color-mix(in srgb, ${ref(a)} ${aPct}%, ${ref(bTok)})`;
  }
  if ((m = v.match(/^([\w.-]+)\s*@(\d+)%$/))) return `color-mix(in srgb, ${ref(m[1])} ${m[2]}%, transparent)`;
  if (/^[\w.-]+$/.test(v) && v in tokens.semantic[theme]) return ref(v);
  fail(`semantic.${theme}.${key}: cannot resolve "${v}"`);
}
function themeBlock(theme) {
  const out = [];
  for (const [key, t] of entries(tokens.semantic[theme])) {
    if (key === "accent") continue; // set per accent below
    const v = String(t.$value);
    const pair = v.match(/^([\w.-]+) on ([\w.-]+)$/); // "fg on bg"
    if (pair) {
      out.push(decl(`${cssName(key)}-fg`, ref(pair[1])), decl(`${cssName(key)}-bg`, ref(pair[2])));
    } else {
      out.push(decl(cssName(key), semanticValue(theme, key, v)));
    }
  }
  return out;
}

// Accents: light uses the 600 step, dark the 300 step (matches semantic.light/dark.accent for cobalt).
const accentStep = { light: "600", dark: "300" };
for (const theme of ["light", "dark"]) {
  const def = tokens.semantic[theme].accent.$value;
  if (P.color.accent.cobalt[accentStep[theme]].$value !== def) fail(`${theme} accent step mismatch`);
}
const accents = Object.keys(P.color.accent).filter((k) => !k.startsWith("$"));

// ---------- elevation ----------
const elevationValue = (v) =>
  v.replace(/\b(border|surface|text)\.[\w-]+\b/g, (m) => {
    if (!(m in tokens.semantic.light)) fail(`elevation ref ${m} unknown`);
    return ref(m);
  });
const elevLight = [];
const elevDark = [];
for (const [k, v] of entries(tokens.elevation)) {
  if (k.endsWith("-dark")) elevDark.push(decl(k.replace(/-dark$/, ""), elevationValue(v.$value)));
  else elevLight.push(decl(k, elevationValue(v.$value)));
}

// Each theme block carries the full elevation set (elev-4 references a themed border).
const elevMerged = (over) => {
  const key = (l) => l.trim().split(":")[0];
  const o = new Map(over.map((l) => [key(l), l]));
  return elevLight.map((l) => o.get(key(l)) ?? l);
};

// ---------- density ----------
const densitySlug = {
  "Track row": "row-track",
  "Sidebar row": "row-sidebar",
  "Queue row": "row-queue",
  "Directory row (Genres, artists list)": "row-directory",
  "Settings row (min)": "row-settings-min",
  "Key / value row": "row-kv",
};
const densities = {};
for (const [name, steps] of entries(tokens.density)) {
  const slug = densitySlug[name] ?? fail(`density "${name}" has no slug; add it to densitySlug`);
  for (const [step, v] of Object.entries(steps)) (densities[step] ??= []).push(decl(slug, v));
}

// ---------- customization: artwork radius 0 / 4 / 6 / 8 ----------
const artOpt = tokens.customization.find((c) => c.k === "Artwork radius");
const artSteps = artOpt.how.split("/").map((s) => s.trim());
const radiusByPx = Object.fromEntries(entries(P.radius).map(([k, v]) => [v.$value, k]));
const artBlocks = artSteps.map((n) => {
  const val = n === "0" ? "0" : radiusByPx[`${n}px`] ? `var(--${radiusByPx[`${n}px`]})` : fail(`art radius ${n} off scale`);
  return `[data-art-radius="${n}"] {\n${decl("art-radius", val)}\n}`;
});

// ---------- motion: reduced motion makes everything instant ----------
const durationZero = entries(P.duration).map(([k]) => decl(k, "0ms"));

// ---------- write ----------
const block = (sel, lines) => `${sel} {\n${lines.join("\n")}\n}`;
const css = [
  `/* GENERATED by scripts/build-tokens.mjs from tokens.json + layout.tokens.json. Do not edit. */`,
  block(":root", [...primitive, ...typeVars]),
  block(":root:lang(ar)", arabicTypeVars),
  block('[data-theme="light"]', [...themeBlock("light"), ...elevLight, "  color-scheme: light;"]),
  block('[data-theme="dark"]', [...themeBlock("dark"), ...elevMerged(elevDark), "  color-scheme: dark;"]),
  ...accents.flatMap((a) =>
    ["light", "dark"].map((th) =>
      block(`[data-theme="${th}"][data-accent="${a}"]`, [decl("accent", P.color.accent[a][accentStep[th]].$value)]),
    ),
  ),
  ...Object.entries(densities).map(([step, lines]) => block(`[data-density="${step}"]`, lines)),
  ...artBlocks,
  block(":root[data-motion=\"reduce\"]", durationZero),
  `@media (prefers-reduced-motion: reduce) {\n${block(":root", durationZero)}\n}`,
  ...typeClasses,
].join("\n\n");

mkdirSync(dirname(OUT), { recursive: true });
const names = (lines) => lines.map((l) => l.trim().match(/^--([\w-]+):/)?.[1]).filter(Boolean);
const manifest = {
  accents,
  densities: Object.keys(densities),
  artRadius: artSteps,
  semantic: names(themeBlock("light")),
  space: entries(P.space).map(([k]) => k),
  radius: entries(P.radius).map(([k]) => k),
  elevation: names(elevLight),
  density: names(Object.values(densities)[0]),
  type: entries(tokens.typography).map(([k]) => k),
  control: entries(P.size.control).map(([k]) => k),
  icon: entries(P.size.icon).map(([k]) => k),
};
writeFileSync(
  resolve(root, "src/styles/token-names.ts"),
  `// GENERATED by scripts/build-tokens.mjs. Do not edit.
export const TOKENS = ${JSON.stringify(manifest, null, 2)} as const;
`,
);
writeFileSync(OUT, css + "\n");
console.log(`build-tokens: wrote ${OUT.replace(root, ".")} (${css.split("\n").length} lines, accents: ${accents.join(", ")})`);
