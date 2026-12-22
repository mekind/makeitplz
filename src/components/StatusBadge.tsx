import { reasonLabel, STATUS_LABEL, type ProposalView } from "@shared/types";

export function StatusBadge({ proposal, lead }: { proposal: ProposalView; lead?: boolean }) {
  const reason = proposal.status === "impossible" ? reasonLabel(proposal.impossibleReason) : null;
  return (
    <div className="badges">
      {lead ? <span className="badge lead">현재 1위</span> : null}
      {proposal.carryRank ? <span className="badge carry">🔥 지난주 {proposal.carryRank}위 이월</span> : null}
      <span className={`badge ${proposal.status}`}>{reason ?? STATUS_LABEL[proposal.status]}</span>
    </div>
  );
}
