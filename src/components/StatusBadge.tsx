import { reasonLabel, STATUS_LABEL, type ProposalView } from "@shared/types";
import { Badge } from "@/ui";

/**
 * "투표 중" badge is omitted — the plaza filter already communicates that state.
 * Lead / carry / non-voting statuses still show.
 */
export function StatusBadge({ proposal, lead, tied }: { proposal: ProposalView; lead?: boolean; tied?: boolean }) {
  const reason = proposal.status === "impossible" ? reasonLabel(proposal.impossibleReason) : null;
  const showStatus = proposal.status !== "voting";
  return (
    <>
      {lead ? <Badge tone="lead">{tied ? "공동 1위" : "현재 1위"}</Badge> : null}
      {proposal.carryRank ? <Badge tone="carry">지난 회차 {proposal.carryRank}위 이월</Badge> : null}
      {showStatus ? <Badge tone={proposal.status === "shipped" ? "shipped" : proposal.status === "winner" ? "winner" : "muted"}>{reason ?? STATUS_LABEL[proposal.status]}</Badge> : null}
    </>
  );
}
