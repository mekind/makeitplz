import { useEffect, useId, useRef, useState } from "react";
import { useLab } from "@/lib/lab";
import { IconSliders } from "@/ui";

function SwitchRow({
  label,
  description,
  on,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  on: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button type="button" className={on ? "switch-row on" : "switch-row"} role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <span className="switch-ui" aria-hidden="true">
        <span className="knob" />
      </span>
    </button>
  );
}

export function LabSwitch() {
  const lab = useLab();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const active = !lab.safe && (lab.appliedTheme === "dark" || lab.pixelPet || lab.sparkles);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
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
    <div className="lab-slot" ref={rootRef}>
      <button
        type="button"
        className={active ? "lab-trigger is-on" : "lab-trigger"}
        aria-label="실험실 스위치"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <IconSliders />
      </button>
      {open ? (
        <div className="lab-drawer" id={panelId} role="dialog" aria-label="실험실 스위치">
          <p className="ui-kicker">LAB</p>
          <h2>실험실 스위치</h2>
          {lab.safe ? <p className="note">클린 모드예요. 주소에서 safe=1 을 지우면 실험 효과가 다시 켜져요.</p> : null}
          <SwitchRow label="미드나잇 랩" description="어두운 실험실 배경" on={lab.appliedTheme === "dark"} disabled={lab.safe} onChange={(on) => lab.setTheme(on ? "dark" : "light")} />
          <SwitchRow label="픽셀 펫" description="화면 아래를 걷는 Week 0 펫" on={lab.pixelPet && !lab.safe} disabled={lab.safe} onChange={lab.setPixelPet} />
          <SwitchRow label="커서 별가루" description="포인터를 따라오는 가루" on={lab.sparkles && !lab.safe} disabled={lab.safe} onChange={lab.setSparkles} />
        </div>
      ) : null}
    </div>
  );
}
