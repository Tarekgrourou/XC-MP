// A path with its Copy button (Properties, Settings › About), and the button alone (Info tab). Interface text can't be
// selected (base.css), so this is how a path is copied.
import { useEffect, useState } from "react";
import { t } from "../i18n";
import { IconButton } from "./controls";

export function CopyPathButton({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <IconButton
      icon={copied ? "check" : "dup"}
      label={t(copied ? "info.copied" : "info.copyPath")}
      size="xs"
      onClick={() => void navigator.clipboard.writeText(path).then(() => setCopied(true))}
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
