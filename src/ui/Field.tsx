import type { InputHTMLAttributes, ReactNode } from "react";

export function Field({
  label,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: ReactNode;
}) {
  return (
    <label className={["ui-field", className].filter(Boolean).join(" ")}>
      {label ? <span className="sr-only">{label}</span> : null}
      <input className="ui-input" {...props} />
    </label>
  );
}
