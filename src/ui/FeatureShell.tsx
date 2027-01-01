import type { ReactNode } from "react";

/**
 * Weekly feature modules wrap content in FeatureShell so museum runners
 * share board surface, padding, and typography without copying page CSS.
 */
export function FeatureShell({
  kicker,
  title,
  description,
  children,
  className = "",
}: {
  kicker?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={["ui-feature", className].filter(Boolean).join(" ")}>
      {kicker ? <p className="ui-kicker">{kicker}</p> : null}
      <h2 className="ui-feature-title">{title}</h2>
      {description ? <p className="ui-lede">{description}</p> : null}
      <div className="ui-feature-body">{children}</div>
    </section>
  );
}
