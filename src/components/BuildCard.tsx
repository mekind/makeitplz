import { Link } from "react-router-dom";
import { buildCardHeadline } from "@shared/buildCard";
import type { PreviousBuildView } from "@shared/types";
import { ResultsXNote } from "@/components/ResultsXNote";

export function BuildCard({ build, currentWeekId }: { build: PreviousBuildView; currentWeekId: string }) {
  const now = Date.now();
  const title = build.title ?? build.excludedWinner?.title;
  const reasonParts = [build.excludedWinner?.reasonLabel, build.excludedWinner?.comment].filter(Boolean);

  return (
    <aside className="build-card" aria-label="지난 회차 제작">
      <p className="build-card-kicker">{buildCardHeadline(build, now, currentWeekId)}</p>
      {title ? (
        build.phase === "shipped" && build.featureId ? (
          <Link className="build-card-title" to={`/gallery/${build.featureId}`}>
            {title}
          </Link>
        ) : (
          <p className="build-card-title">{title}</p>
        )
      ) : null}
      {build.pickReason ? <p className="build-card-pick-reason">선정 이유: {build.pickReason}</p> : null}
      {build.excludedWinner ? (
        <p className="build-card-reason">
          제외: {build.excludedWinner.title}
          {reasonParts.length > 0 ? ` · ${reasonParts.join(" · ")}` : ""}
        </p>
      ) : null}
      <ResultsXNote className="build-card-results-x" />
    </aside>
  );
}
