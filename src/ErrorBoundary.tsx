// Stage 6 crash handling: a render error is logged (local log file only) and the view reloads once per session.
// There is no crash screen in the design, so a second failure in the same session leaves the view empty
// rather than inventing UI (a visible crash message would be a change request).
import { Component, type ReactNode } from "react";
import { logLine } from "./logging";

const KEY = "xcmp-reloaded-after-error";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    logLine(5, `render error: ${error.stack ?? error.message}${info.componentStack ?? ""}`); // strings-ok: log file text, not UI
    if (!sessionStorage.getItem(KEY)) {
      sessionStorage.setItem(KEY, "1");
      location.reload();
    }
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
