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

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
