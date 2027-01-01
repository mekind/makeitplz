import { closeWeekdayKo, formatCloseClock, formatKstMdDowTime, shiftWeekId } from "./week";
import type { PreviousBuildView } from "./types";

function weekWord(buildWeekId: string, currentWeekId: string): string {
  if (buildWeekId === currentWeekId) return "이번 회차";
  if (shiftWeekId(currentWeekId, -7) === buildWeekId) return "지난 회차";
  return "이전 회차";
}

export function buildCardHeadline(build: PreviousBuildView, now: number, currentWeekId: string): string {
  const word = weekWord(build.weekId, currentWeekId);
  const target = formatKstMdDowTime(build.shipsAt);
  if (build.phase === "shipped") return `${word} 1등 공개됨`;
  if (build.delayed) return `${word} 1등 공개 지연`;
  if (now >= Date.parse(build.shipsAt) && build.phase !== "tie" && build.fallback !== "choosing") {
    return `${word} 1등 제작 중 · ${closeWeekdayKo()}요일 ${formatCloseClock()} KST 전까지 공개`;
  }
  if (build.fallback === "choosing") return `${word} 1등 제외 · 다음 순위 선택 중`;
  if (build.fallback === "building") return `${word} 차순위 제작 중 · ${target} KST 공개 목표`;
  if (build.phase === "tie") return `${word} 동점 · 운영자 선택 대기`;
  if (build.phase === "pending_leader") return `${word} 투표 마감 · 1등 반영 전`;
  return `${word} 1등 제작 중 · ${target} KST 공개 목표`;
}
