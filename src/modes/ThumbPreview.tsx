// Dev only (?thumb): the T2 Now playing card (1.2 CR-21) in every state, at the 100 % and 150 % picture sizes from
// E8 (170 × 106, 255 × 159) and one wide picture, on a light and a dark taskbar. Sample text, a plain cover-less
// card (missing cover) and the nothing-playing card. Not shipped: App routes it only in dev builds.
import { useEffect, useRef } from "react";
import { t } from "../i18n";
import { drawThumb, spriteImage, thumbColors, type ThumbModel, type ThumbState } from "../shell/taskbar-thumb";
import { getPrefs } from "../prefs/prefs";

const SIZES: [number, number][] = [
  [170, 106],
  [255, 159],
  [340, 159],
];
const STATES: ThumbState[] = ["playing", "paused", "loading", "error", "none"];

function Card({ w, h, state, light }: { w: number; h: number; state: ThumbState; light: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let live = true;
    void Promise.all([spriteImage("note", 96), spriteImage("disc", 96)]).then(([note, disc]) => {
      if (!live) return;
      const model: ThumbModel = {
        state,
        title: "Holocene (Extended Version for a Long Title)", // strings-ok: dev sample
        artist: "Bon Iver", // strings-ok: dev sample
        album: "Bon Iver, Bon Iver", // strings-ok: dev sample
        posMs: 134000,
        durMs: 336000,
        cover: null,
        last: t("tb.last", { title: "Perth · Bon Iver" }), // strings-ok: dev sample
        rtl: document.documentElement.dir === "rtl",
        labels: { playing: t("tray.playing"), paused: t("tray.paused"), loading: t("tb.loading"), error: t("tb.cantPlay"), nothing: t("pb.nothing") },
      };
      drawThumb(c.getContext("2d")!, w, h, model, thumbColors(light, getPrefs().accent), { note, disc });
    });
    return () => {
      live = false;
    };
  }, [w, h, state, light]);
  return <canvas ref={ref} width={w} height={h} data-thumb={`${state}-${w}x${h}-${light ? "light" : "dark"}`} />;
}

export function ThumbPreview() {
  return (
    <div style={{ display: "grid", gap: "var(--space-400)", padding: "var(--space-400)", blockSize: "100vh", overflow: "auto", boxSizing: "border-box" }}>
      {[true, false].map((light) => (
        <div key={String(light)} style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-400)", alignItems: "flex-start" }}>
          {SIZES.flatMap(([w, h]) => STATES.map((s) => <Card key={`${s}${w}`} w={w} h={h} state={s} light={light} />))}
        </div>
      ))}
    </div>
  );
}
