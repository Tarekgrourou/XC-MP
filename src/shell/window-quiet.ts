// R-08: WebView2 re-composites the whole window on every refresh while any animation runs.
// Decorative loops (the "now playing" bars) pause while the window is unfocused, hidden or minimized.
// CSS reads :root[data-window-quiet].
export function installWindowQuiet(): () => void {
  const root = document.documentElement;
  const update = () => {
    const quiet = document.hidden || !document.hasFocus();
    root.toggleAttribute("data-window-quiet", quiet);
  };
  update();
  window.addEventListener("focus", update);
  window.addEventListener("blur", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    window.removeEventListener("focus", update);
    window.removeEventListener("blur", update);
    document.removeEventListener("visibilitychange", update);
    root.removeAttribute("data-window-quiet");
  };
}
