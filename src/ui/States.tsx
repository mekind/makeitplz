import type { ReactNode } from "react";
import { Button } from "./Button";

export function EmptyState({ children }: { children?: ReactNode }) {
  return <p className="ui-empty">{children}</p>;
}

export function ErrorState({
  message,
  onRetry,
  compact = false,
}: {
  message: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "ui-error is-compact" : "ui-error"} role="alert">
      <p>{message}</p>
      {onRetry ? (
        <Button variant="primary" onClick={onRetry}>
          다시 불러오기
        </Button>
      ) : null}
    </div>
  );
}

export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div className="ui-loading" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="ui-skeleton" />
      ))}
    </div>
  );
}
