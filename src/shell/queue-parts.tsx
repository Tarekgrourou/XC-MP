// What the queue panel and the full-screen queue share (1.4 CR-37, 38, 49): the Repeat one notice, playing an added
// track, the keys of a list of rows with one tab stop.
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from "react";
import { player, usePlayer } from "../library/player";
import { t, tx } from "../i18n";
import { Icon } from "../ui/Icon";
import { Button } from "../ui/controls";

/** Repeat one is why nothing below plays (CR-38). The status box is always there, so its text is read once when it comes.
    `onOff`: the button goes away with the notice, so the caller takes the focus. */
export function RepeatOneNotice({ onOff }: { onOff: () => void }) {
  const { track, repeat } = usePlayer();
  return (
    <div role="status">
      {track && repeat === "one" ? (
        <div className="q-one">
          <Icon name="repeat-one" size="sm" className="q-one-icon" />
          <span className="q-one-text">
            <span className="t-body-strong">{t("q.one.title")}</span>
            <span className="t-meta">{tx("q.one.body", { title: <span key="title" className="meta" dir="auto">{track.title}</span> })}</span>
          </span>
          <Button
            onClick={() => {
              onOff();
              void player.setRepeat("off");
            }}
          >
            {t("q.one.off")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Play an Added by you entry now: move it to the front, then skip to it (no queue jump command yet). */
export async function playUpNext(i: number) {
  if (!player.available) return;
  if (i > 0) await player.moveUpNext(i, 0);
  await player.next();
  await player.resume();
}

/** One tab stop for `n` rows marked `data-q={i}`: ↑ ↓ Home End move. Playing a row redraws the list, so the focus goes
    to its first row then, or to `lost` when no row is left. `rows` changes with every new queue. */
export function useRowKeys(list: RefObject<HTMLElement | null>, n: number, rows: unknown, lost?: () => void) {
  const [focus, setFocus] = useState(0);
  const f = Math.max(0, Math.min(focus, n - 1));
  const want = useRef(-1);
  const inside = useRef(false);
  const row = (i: number) => list.current?.querySelector<HTMLElement>(`[data-q="${i}"]`);
  useEffect(() => {
    if (want.current < 0) return;
    row(want.current)?.focus();
    want.current = -1;
  });
  useEffect(() => {
    const at = document.activeElement;
    if (!inside.current || (at && at !== document.body && !at.matches("dialog"))) return;
    if (!n) inside.current = false;
    setFocus(0);
    const first = row(0);
    if (first) first.focus();
    else if (n) want.current = 0; // not drawn yet: after the next render
    else lost?.();
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    f,
    setFocus,
    /** true when the key moved the focus */
    move(e: KeyboardEvent): boolean {
      const i = Number((document.activeElement as HTMLElement | null)?.dataset.q ?? -1);
      if (i < 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
      const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -2;
      if (to === -2) return false;
      want.current = Math.max(0, Math.min(n - 1, to));
      setFocus(want.current);
      row(want.current)?.focus();
      e.preventDefault();
      return true;
    },
    onFocus: () => void (inside.current = true),
    // not called for a focused row that is redrawn: React sends no events while it changes the page
    onBlur: (e: FocusEvent) => void (inside.current = !!list.current?.contains(e.relatedTarget as Node | null)),
  };
}
