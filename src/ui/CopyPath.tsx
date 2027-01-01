// A path with its Copy button (Properties, Settings › About), and the button alone (Info tab). Interface text can't be
// selected (base.css), so this is how a path is copied.
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { pushInfoToast } from "../library/player";
import { IconButton } from "./controls";

/** `what`: what is copied, for the button's name; without it, the path. */
export function CopyPathButton({ path, what }: { path: string; what?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <IconButton
      icon={copied ? "check" : "dup"}
      label={copied ? t("info.copied") : what ? t("info.copy", { what: what.toLowerCase() }) : t("info.copyPath")}
      size="xs"
      onClick={() => void navigator.clipboard.writeText(path).then(() => setCopied(true), () => pushInfoToast({ text: t("info.copyFailed"), failed: true }))}
    />
  );
}

export function PathWithCopy({ path }: { path: string }) {
  return (
    <span className="path-copy">
      <span className="path-copy-text" dir="ltr">{path}</span>
      <CopyPathButton path={path} />
    </span>
  );
}
