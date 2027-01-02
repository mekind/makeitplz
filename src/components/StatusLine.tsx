import { ROUND1_OPEN_STATUS } from "@shared/copy";
import { calendarDDay, closeWeekdayKo, formatCloseClock, isPreLaunch, launchRoundNumber, preLaunchStatusText } from "@shared/week";
import type { PlazaBuildPhase, WeekView } from "@shared/types";
import { useEffect, useState } from "react";

function phaseLabel(phase: PlazaBuildPhase): { text: string; live: boolean } {
  switch (phase) {
    case "voting":
      return { text: "투표 진행 중", live: true };
    case "tie":
      return { text: "동점, 운영자 선택 대기", live: false };
    case "pending_leader":
      return { text: "투표 마감, 1등 반영 전", live: false };
    case "winner":
      return { text: "1등 확정, 목요일 공개 목표", live: false };
    case "shipped":
      return { text: "1등 배포 완료", live: false };
    case "no_winner":
      return { text: "유효 표 없음", live: false };
  }
}

export function StatusLine({ week, buildPhase }: { week: WeekView; buildPhase: PlazaBuildPhase }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  if (isPreLaunch(new Date(now)) && !week.voteOpen) {
    return (
      <div className="status-line" role="status">
        <span>{preLaunchStatusText()}</span>
      </div>
    );
  }

  if (launchRoundNumber(week.id) === 1 && week.voteOpen) {
    return (
      <div className="status-line" role="status">
        <span className="status-live">{ROUND1_OPEN_STATUS}</span>
      </div>
    );
  }

  const phase = phaseLabel(buildPhase);
  const voteDDay = Math.max(0, calendarDDay(week.voteDeadlineAt, new Date(now)));

  return (
    <div className="status-line" role="status">
      <span className={phase.live ? "status-live" : undefined}>{phase.text}</span>
      <span className="status-sep" aria-hidden="true">
        ·
      </span>
      {week.voteOpen ? (
        <span>
          {closeWeekdayKo()}요일 {formatCloseClock()} KST 마감 <span className="status-dday">D-{voteDDay}</span>
        </span>
      ) : (
        <span>다음 주 광장으로 넘어가기 전</span>
      )}
    </div>
  );
}
