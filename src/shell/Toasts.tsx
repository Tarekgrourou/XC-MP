// Toast host: S-07 (can't play, once per format per session, 8 s) and S-10 (output lost → reconnected · Resume).
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import { dismissToast, player, useToasts } from "../library/player";
import { OutputLostToast } from "./LibraryStates";
import { t as tr, tx } from "../i18n";

export function Toasts({ onChooseOutput }: { onChooseOutput: () => void }) {
  const toasts = useToasts();
  if (!toasts.length) return null;
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((t) =>
        t.kind === "output-lost" ? (
          <OutputLostToast key={t.id} device={t.device} onChoose={onChooseOutput} onClose={() => dismissToast(t.id)} />
        ) : t.kind === "info" ? (
          <div key={t.id} className="ls-toast" role="status">
            {t.failed ? <Icon name="warn" size="sm" className="ls-toast-icon" /> : <Icon name="check" size="sm" />}
            <span className="t-body">{t.text}</span>
            {t.action ? (
              <Button
                variant="secondary"
                icon={t.action.icon ?? "undo"}
                onClick={() => {
                  t.action!.run();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </Button>
            ) : null}
            <IconButton icon="close" label={tr("toast.dismiss")} size="xs" onClick={() => dismissToast(t.id)} />
          </div>
        ) : t.kind === "output-restored" ? (
          <div key={t.id} className="ls-toast" role="status">
            <Icon name="check" size="sm" />
            <span className="t-body">
              {tx("s10.restored", { device: <span dir="auto">{t.device}</span> })}
            </span>
            <Button
              variant="secondary"
              onClick={() => {
                void player.resume();
                dismissToast(t.id);
              }}
            >
              {tr("s10.resume")}
            </Button>
            <IconButton icon="close" label={tr("toast.dismiss")} size="xs" onClick={() => dismissToast(t.id)} />
          </div>
        ) : (
          <div key={t.id} className="ls-toast" role="status">
            <Icon name="warn" size="sm" className="ls-toast-icon" />
            <span className="t-body">
              {t.format ? tx("s07.skipped", { title: <span dir="auto">{t.title}</span>, format: t.format }) : tx("s07.skippedNoFormat", { title: <span dir="auto">{t.title}</span> })}
            </span>
            <IconButton icon="close" label={tr("toast.dismiss")} size="xs" onClick={() => dismissToast(t.id)} />
          </div>
        ),
      )}
    </div>
  );
}
