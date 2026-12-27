// WebView2's own right-click menu (Back, Refresh, Save as, Print) is never part of the app: its Refresh loads the page
// again and lands on Home. It opened wherever the app has no menu of its own, and with the Menu key when the key came
// up before the app's menu was there. Text fields keep it for Cut, Copy and Paste.
const FIELDS = 'textarea, [contenteditable="true"], input:not([type="range"], [type="checkbox"], [type="radio"], [type="button"])';

export function blockBrowserMenu() {
  window.addEventListener("contextmenu", (e) => {
    if (!(e.target instanceof Element && e.target.closest(FIELDS))) e.preventDefault();
  });
}
