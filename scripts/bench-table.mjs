// Summarises bench-webview scroll results tagged <build>-<page>-r<n> into a markdown table: frame p95 ms / long
// animation frames per run, side by side per build.  node scripts/bench-table.mjs <dir> l2 l3
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const [dir, ...builds] = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => /^bench-\dx-.+-r\d\.json$/.test(f));
const cell = new Map();
const pages = new Set();
for (const f of files) {
  const [, rate, build, page, run] = f.match(/^bench-(\d)x-([a-z0-9]+)-(.+)-r(\d)\.json$/);
  pages.add(page);
  for (const s of JSON.parse(readFileSync(resolve(dir, f), "utf8")).scroll ?? []) {
    const k = `${page}|${rate}|${s.name}|${build}`;
    const v = cell.get(k) ?? [];
    v[Number(run) - 1] = `${s.frames.p95}/${s.longAnimationFrames}`;
    cell.set(k, v);
  }
}
const rows = [`| Page | Rate | Pattern | ${builds.join(" | ")} |`, `|---|---|---|${builds.map(() => "---").join("|")}|`];
const keys = [...new Set([...cell.keys()].map((k) => k.split("|").slice(0, 3).join("|")))].sort();
for (const k of keys) {
  const [page, rate, name] = k.split("|");
  rows.push(`| ${page} | ${rate}× | ${name} | ${builds.map((b) => (cell.get(`${k}|${b}`) ?? []).map((x) => x ?? "–").join(" · ") || "–").join(" | ")} |`);
}
console.log(rows.join("\n"));
