import test from "node:test";
import assert from "node:assert/strict";
import { contrast, luminance, TARGET, veilFor } from "../../src/modes/ambient-ground.ts";

const VEIL = [18, 20, 24];
const TEXT = luminance(173, 173, 183);
const after = (c, a) => luminance(...c.map((v, i) => v * (1 - a) + VEIL[i] * a));

test("the text reads on any one-colour cover", () => {
  for (const c of [[255, 255, 255], [0, 0, 0], [255, 230, 0], [128, 128, 128], [20, 60, 200]]) {
    const a = veilFor([...c, 255], VEIL, TEXT);
    assert.ok(a >= 0.55 && a < 1, `${c}: ${a}`);
    assert.ok(contrast(TEXT, after(c, a)) >= TARGET, `${c}`);
  }
});

test("a light spot decides, not the average", () => {
  const dark = veilFor([10, 10, 10, 255], VEIL, TEXT);
  const spot = veilFor([10, 10, 10, 255, 255, 255, 255, 255], VEIL, TEXT);
  assert.ok(spot > dark);
});
