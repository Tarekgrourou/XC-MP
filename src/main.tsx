import React from "react";
import ReactDOM from "react-dom/client";
import sprite from "./assets/icons.svg?raw";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { applyPrefs, hydratePrefs } from "./prefs/prefs";
import { App } from "./App";

applyPrefs();
document.body.insertAdjacentHTML("afterbegin", sprite);
void hydratePrefs();

// Bench builds only (vite --mode bench); tree-shaken from normal builds.
if (import.meta.env.VITE_BENCH) {
  (window as unknown as { __xcmpRunBench: (o?: { only?: "scroll"; page?: "all-music" | "albums" | "artists" | "playlist"; playlistId?: number }) => Promise<unknown> }).__xcmpRunBench = (o) =>
    import("./dev/bench").then((m) => m.run(o));
  // gate scripts open pages directly (e.g. a given album)
  void import("./shell/nav").then((m) => ((window as unknown as { __xcmpNavigate: typeof m.navigate }).__xcmpNavigate = m.navigate));
  void import("./prefs/prefs").then((m) => ((window as unknown as { __xcmpSetPrefs: typeof m.setPrefs }).__xcmpSetPrefs = m.setPrefs));
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
