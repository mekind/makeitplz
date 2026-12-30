import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Tabs({
  className = "",
  children,
  label,
}: {
  className?: string;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <div className={["ui-tabs", className].filter(Boolean).join(" ")} role="tablist" aria-label={label}>
      {children}
    </div>
  );
}

export function Tab({
  active = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={["ui-tab", active ? "is-on" : "", className].filter(Boolean).join(" ")}
      {...props}
    />
  );
}

export function Segmented({
  className = "",
  children,
  label,
}: {
  className?: string;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <div className={["ui-segmented", className].filter(Boolean).join(" ")} role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function Segment({
  active = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button type="button" className={["ui-segment", active ? "is-on" : "", className].filter(Boolean).join(" ")} {...props} />
  );
}
