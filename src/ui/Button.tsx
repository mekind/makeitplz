import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "ghost" | "soft" | "vote";

export function Button({
  variant = "primary",
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={["ui-btn", `ui-btn--${variant}`, className].filter(Boolean).join(" ")} {...props}>
      {children}
    </button>
  );
}
