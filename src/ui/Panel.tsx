import type { HTMLAttributes, ReactNode } from "react";

export function Panel({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLElement> & { children?: ReactNode }) {
  return (
    <section className={["ui-panel", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </section>
  );
}
