// Sample pins for the browser preview (mock library). Names are sample data, not UI strings.
import type { PinInfo } from "../library/collections";

/** Browser preview only (mock library): `?pins=N` shows N sample pins so the Pinned grid can be checked. */
export function mockPins(): PinInfo[] {
  if (typeof location === "undefined") return [];
  const n = Math.max(0, Math.min(60, Number(new URLSearchParams(location.search).get("pins") ?? 0) || 0));
  const kinds: PinInfo["kind"][] = ["album", "album", "playlist", "artist", "album", "decade", "genre"];
  const names = ["Virgins", "Untrue", "In Rainbows", "Tim Hecker", "Bloom", "", "", "Helplessness Blues", "Field Notes", "Holly Herndon"];
  return Array.from({ length: n }, (_, i) => {
    const kind = kinds[i % kinds.length];
    return { kind, id: kind === "decade" ? 1970 + (i % 5) * 10 : i + 1, name: names[i % names.length] || `Item ${i + 1}` };
  });
}

