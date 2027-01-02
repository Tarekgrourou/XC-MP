// Unit tests for the output picker's rows (src/library/devices.ts). Run: node --test scripts/tests/devices.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceRows } from "../../src/library/devices.ts";

const d = (label, adapter, kind, more = {}) => ({ id: `${label}|${adapter}`, name: adapter ? `${label} (${adapter})` : label, label, adapter, kind, isDefault: false, missing: false, ...more });
const read = (list) => deviceRows(list).map((r) => [r.title, r.sub, r.icon]);

test("the title is the part that tells devices apart, the icon is the type Windows gives", () => {
  assert.deepEqual(
    read([
      d("Speakers", "PRO X 2 LIGHTSPEED", "speakers"),
      d("Headphones", "Logi Z207", "headphones"),
      d("G274F", "NVIDIA High Definition Audio", "hdmi"),
      d("Digital Output", "3- High Definition Audio Device", "digital"),
      d("Line", "USB", "other"),
    ]),
    [
      ["PRO X 2 LIGHTSPEED", "Speakers", "speaker"],
      ["Logi Z207", "Headphones", "headphones"],
      ["G274F", "NVIDIA High Definition Audio", "monitor"],
      ["Digital Output", "3- High Definition Audio Device", "digital-out"],
      ["Line", "USB", "speaker"],
    ],
  );
});

test("no adapter: one line, the full name", () => {
  assert.deepEqual(read([d("Speakers", undefined, "speakers")]), [["Speakers", null, "speaker"]]);
});

test("two rows that would read the same get the full name, the others stay", () => {
  assert.deepEqual(read([d("Speakers", "USB", "speakers", { id: "1" }), d("Speakers", "USB", "speakers", { id: "2" }), d("Headphones", "USB", "headphones")]), [
    ["Speakers (USB)", null, "speaker"],
    ["Speakers (USB)", null, "speaker"],
    ["USB", "Headphones", "headphones"],
  ]);
});
