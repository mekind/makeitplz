import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IconMore } from "./icons";

export interface OverflowAction {
  id: string;
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

export function OverflowMenu({
  label = "더보기",
  actions,
  children,
}: {
  label?: string;
  actions: OverflowAction[];
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="ui-overflow" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ui-overflow-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {children ?? <IconMore />}
      </button>
      {open ? (
        <div className="ui-overflow-menu" id={menuId} role="menu">
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              className={action.danger ? "is-danger" : undefined}
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
                action.onSelect();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
