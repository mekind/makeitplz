import { Link } from "react-router-dom";
import { formatKstMdDowTime } from "@shared/week";
import type { PreviousBuildView } from "@shared/types";

function headline(build: PreviousBuildView, now: number): string {
  const target = formatKstMdDowTime(build.shipsAt);
  if (build.excludedWinner && build.fallback === "choosing") {
    return "지난주 1등 제외 · 다음 순위 선택 중";
  }
  if (build.excludedWinner && build.fallback === "building") {
    return `지난주 차순위 제작 중 · ${target} 공개 목표`;
  }
  if (build.phase === "tie") return "지난주 동점 · 운영자 선택 대기";
  if (build.phase === "pending_leader") return "지난주 투표 마감 · 1등 반영 전";
  if (build.phase === "shipped") return "지난주 1등 공개됨";
  if (build.delayed) return "지난주 1등 공개 지연";
  if (now >= Date.parse(build.shipsAt)) return "금요일 23:59 전까지 공개";
  return `지난주 1등 제작 중 · ${target} 공개 목표`;
}

export function BuildCard({ build }: { build: PreviousBuildView }) {
  const now = Date.now();
  const title = build.title ?? build.excludedWinner?.title;
  const reason = [build.excludedWinner?.reasonLabel, build.excludedWinner?.comment].filter(Boolean).join(" · ");

  return (
    <aside className="build-card" aria-label="지난주 제작">
      <p className="build-card-kicker">{headline(build, now)}</p>
      {title ? (
        build.phase === "shipped" && build.featureId ? (
          <Link className="build-card-title" to={`/gallery/${build.featureId}`}>
            {title}
          </Link>
        ) : (
          <p className="build-card-title">{title}</p>
        )
      ) : null}
      {reason ? <p className="build-card-reason">{reason}</p> : null}
      {build.fallback === "choosing" ? <p className="build-card-reason">다음 순위 기능을 고르는 중이에요.</p> : null}
      {build.fallback === "building" ? <p className="build-card-reason">다음 순위 기능을 만들고 있어요.</p> : null}
    </aside>
  );
}
