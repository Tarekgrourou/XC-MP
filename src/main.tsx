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
  (window as unknown as { __xcmpRunBench: () => Promise<unknown> }).__xcmpRunBench = () =>
    import("./dev/bench").then((m) => m.run());
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
