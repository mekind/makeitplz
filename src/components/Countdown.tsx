import { useEffect, useState } from "react";
import { calendarDDay } from "@shared/week";

function remainLabel(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${days}일 ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function Countdown({ shipsAt }: { shipsAt: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dDay = Math.max(0, calendarDDay(shipsAt, new Date(now)));
  const remain = Date.parse(shipsAt) - now;

  return (
    <div className="ship-wrap">
      <p className="ship-badge">
        <span className="mono">SUN 21:00</span>
        <span>배포 예정</span>
        <span className="mono">· D-{dDay}</span>
      </p>
      <p className="ship-remain mono">{remain > 0 ? `남은 시간 ${remainLabel(remain)}` : "배포 시각을 지났어요"}</p>
    </div>
  );
}
