import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";

export const Field = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & {
    label?: ReactNode;
  }
>(function Field({ label, className = "", ...props }, ref) {
  return (
    <label className={["ui-field", className].filter(Boolean).join(" ")}>
      {label ? <span className="sr-only">{label}</span> : null}
      <input ref={ref} className="ui-input" {...props} />
    </label>
  );
});
