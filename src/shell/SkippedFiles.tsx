// "Details" of a Delete file result: the files that stayed, each with its reason.
import { useSyncExternalStore } from "react";
import { t, type MessageKey } from "../i18n";
import { skippedFiles } from "../library/remove";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/Dialog";

const LIMIT = 80; // more rows than this would need a virtual list; the rest is counted

export function SkippedHost() {
  const list = useSyncExternalStore(skippedFiles.subscribe, skippedFiles.get);
  if (!list) return null;
  const close = () => skippedFiles.set(null);
  return (
    <Dialog title={t("del.details.title", { n: list.length })} size="lg" onClose={close} actions={<Button variant="secondary" data-autofocus onClick={close}>{t("action.close")}</Button>}>
      <ul className="xc-dialog-list skipped-list">
        {list.slice(0, LIMIT).map((f) => (
          <li key={f.id} className="skipped-row">
            <span className="t-body skipped-name" dir="auto">{f.path.replace(/^.*[\\/]/, "")}</span>
            <span className="t-meta skipped-name" dir="ltr" title={f.path}>{f.path}</span>
            <span className="t-meta skipped-why">{t(`del.why.${f.reason}` as MessageKey)}</span>
          </li>
        ))}
        {list.length > LIMIT ? <li className="t-meta">{t("missing.list.more", { n: list.length - LIMIT })}</li> : null}
      </ul>
    </Dialog>
  );
}
