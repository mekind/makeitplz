import type { HTMLAttributes, ReactNode } from "react";

export function Board({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLElement> & { children?: ReactNode }) {
  return (
    <section className={["ui-board", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </section>
  );
}

export function BoardHead({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }) {
  return (
    <div className={["ui-board-head", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </div>
  );
}

export function BoardFoot({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }) {
  return (
    <div className={["ui-board-foot", className].filter(Boolean).join(" ")} {...props}>
      {children}
    </div>
  );
}

export function BoardRow({
  lead = false,
  highlight = false,
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLElement> & {
  lead?: boolean;
  highlight?: boolean;
  children?: ReactNode;
}) {
  return (
    <article
      className={["ui-row", lead ? "is-lead" : "", highlight ? "is-highlight" : "", className].filter(Boolean).join(" ")}
      {...props}
    >
      {children}
    </article>
  );
}
