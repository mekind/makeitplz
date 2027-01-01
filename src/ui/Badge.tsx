import type { HTMLAttributes, ReactNode } from "react";

type Tone = "lead" | "operator" | "muted" | "shipped" | "winner" | "carry" | "default";

export function Badge({
  tone = "default",
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  tone?: Tone;
  children?: ReactNode;
}) {
  return (
    <span className={["ui-badge", `ui-badge--${tone}`, className].filter(Boolean).join(" ")} {...props}>
      {children}
    </span>
  );
}
