// Settings › Library › Removed files: the count, and Show, which opens the Removed page (1.3 CR-30; it replaces the
// 1.0 dialog: Restore per file, per album and Restore all live there now).
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { t } from "../i18n";
import { library, usingRealLibrary } from "../library/client";
import { excluded } from "../library/remove";
import { navigate } from "../shell/nav";
import { Button } from "../ui/controls";
import { closeSettings, Row } from "./SettingsDialog";

export function ExcludedRow() {
  const changed = useSyncExternalStore(library().subscribeChanged, library().getChanged);
  const [total, setTotal] = useState(0);
  const refresh = useCallback(() => {
    if (usingRealLibrary) void excluded.list(null, 1).then((l) => setTotal(l.total));
  }, []);
  useEffect(refresh, [changed, refresh]);
  return (
    <Row label={t("rm.excluded", { n: total })} help={t("rm.excluded.help")}>
      {({ helpId }) => (
        <Button
          variant="secondary"
          disabled={!total}
          aria-describedby={helpId}
          onClick={() => {
            closeSettings();
            navigate("removed");
          }}
        >
          {t("rm.excluded.show")}
        </Button>
      )}
    </Row>
  );
}
