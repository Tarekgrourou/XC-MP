// Toast host: S-07 (can't play, once per format per session, 8 s) and S-10 (output lost → reconnected · Resume).
import { Icon } from "../ui/Icon";
import { Button, IconButton } from "../ui/controls";
import { dismissToast, player, useToasts } from "../library/player";
import { OutputLostToast } from "./LibraryStates";

export function Toasts({ onChooseOutput }: { onChooseOutput: () => void }) {
  const toasts = useToasts();
  if (!toasts.length) return null;
  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((t) =>
        t.kind === "output-lost" ? (
          <OutputLostToast key={t.id} device={t.device} onChoose={onChooseOutput} onClose={() => dismissToast(t.id)} />
        ) : t.kind === "output-restored" ? (
          <div key={t.id} className="ls-toast" role="status">
            <Icon name="check" size="sm" />
            <span className="t-body">
              <span dir="auto">{t.device}</span> reconnected
            </span>
            <Button
              variant="secondary"
              onClick={() => {
                void player.resume();
                dismissToast(t.id);
              }}
            >
              Resume
            </Button>
            <IconButton icon="close" label="Dismiss" size="xs" onClick={() => dismissToast(t.id)} />
          </div>
        ) : (
          <div key={t.id} className="ls-toast" role="status">
            <Icon name="warn" size="sm" className="ls-toast-icon" />
            <span className="t-body">
              Skipped “<span dir="auto">{t.title}</span>”.{t.format ? ` ${t.format} files are not supported.` : " This file can’t be played."}
            </span>
            <IconButton icon="close" label="Dismiss" size="xs" onClick={() => dismissToast(t.id)} />
          </div>
        ),
      )}
    </div>
  );
}
