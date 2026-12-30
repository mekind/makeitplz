import type { ReactNode } from "react";

export function PageHeader({
  kicker,
  title,
  lede,
  children,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="ui-page-header">
      {kicker ? <p className="ui-kicker">{kicker}</p> : null}
      <h1>{title}</h1>
      {lede ? <p className="ui-lede">{lede}</p> : null}
      {children}
    </header>
  );
}
