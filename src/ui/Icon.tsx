import type { CSSProperties } from "react";
import type { IconName } from "./icon-names";

export type IconSize = "xs" | "sm" | "md" | "lg" | "xl";

interface Props {
  name: IconName;
  size?: IconSize;
  /** Accessible label. Omit for decorative icons next to visible text. */
  label?: string;
  className?: string;
}

export function Icon({ name, size = "md", label, className }: Props) {
  const style = { "--icon-size": `var(--icon-${size})` } as CSSProperties;
  return (
    <svg
      className={className ? `icon ${className}` : "icon"}
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <use href={`#xc-${name}`} />
    </svg>
  );
}
