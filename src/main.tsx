import React from "react";
import ReactDOM from "react-dom/client";
import sprite from "./assets/icons.svg?raw";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { applyPrefs, hydratePrefs, usePrefs } from "./prefs/prefs";
import { App } from "./App";
import { installErrorLogging } from "./logging";
import { blockBrowserMenu } from "./browserMenu";
import { ErrorBoundary } from "./ErrorBoundary";

installErrorLogging();
blockBrowserMenu();
applyPrefs();
document.body.insertAdjacentHTML("afterbegin", sprite);
void hydratePrefs().then(() => import("./shell/desktop").then((m) => m.startDesktopSync()));

// Bench builds only (vite --mode bench); tree-shaken from normal builds.
if (import.meta.env.VITE_BENCH) {
  (window as unknown as { __xcmpRunBench: (o?: { only?: "scroll"; page?: "all-music" | "songs-flat" | "songs-grouped" | "albums" | "artists" | "playlist"; playlistId?: number }) => Promise<unknown> }).__xcmpRunBench = (o) =>
    import("./dev/bench").then((m) => m.run(o));
  // gate scripts open pages directly (e.g. a given album)
  void import("./shell/nav").then((m) => ((window as unknown as { __xcmpNavigate: typeof m.navigate }).__xcmpNavigate = m.navigate));
  void import("./prefs/prefs").then((m) => ((window as unknown as { __xcmpSetPrefs: typeof m.setPrefs }).__xcmpSetPrefs = m.setPrefs));
  // 1.3-R gate: Settings › Library › Removed files → the Removed page
  void import("./settings/SettingsDialog").then((m) => ((window as unknown as { __xcmpOpenSettings: typeof m.openSettings }).__xcmpOpenSettings = m.openSettings));
  // 5E gate: plural forms and date formats read back from the live catalogue
  void import("./i18n").then((m) => ((window as unknown as { __xcmpT: typeof m.t }).__xcmpT = m.t));
  void import("./i18n/format").then((m) => ((window as unknown as { __xcmpFormatDate: typeof m.formatDate }).__xcmpFormatDate = m.formatDate));
  // String audit: every catalogue string wrapped in ⟦ ⟧, so visible English without the marks is hard-coded.
  if (localStorage.getItem("xcmp.pseudo")) {
    const { en } = await import("./i18n/en");
    const { registerCatalogue, setLanguage } = await import("./i18n");
    const wrap = (s: string) => `⟦${s}⟧`; // strings-ok: bench pseudo-locale
    registerCatalogue("xx", Object.fromEntries(Object.entries(en).map(([k, v]) =>
      [k, typeof v === "string" ? wrap(v) : Object.fromEntries(Object.entries(v).map(([c, s]) => [c, wrap(s)]))])));
    setLanguage("xx");
  }
}

/** Language, digits and date order are read during render everywhere: a change remounts the app (playback, the
 *  library and the open Settings category live outside React and carry over). */
function Root() {
  const { lang, digits, dateFormat } = usePrefs();
  return <App key={`${lang}|${digits}|${dateFormat}`} />;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </React.StrictMode>,
);
