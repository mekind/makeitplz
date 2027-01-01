import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { STATUS_LABEL, type ProposalStatus } from "@shared/types";
import { ApiError, api } from "@/lib/api";
import { readOwnerToken } from "@/lib/ownerToken";
import { EmptyState, ErrorState, LoadingState, Panel } from "@/ui";
import { NotFound } from "@/pages/NotFound";

interface OwnedProposal {
  id: string;
  title: string;
  status: ProposalStatus;
}

export function ProposalMine() {
  const { id = "" } = useParams();
  const token = id ? readOwnerToken(id) : null;
  const [proposal, setProposal] = useState<OwnedProposal | null>(null);
  const [error, setError] = useState<"missing" | "load" | null>(null);
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!id || !token) {
      setLoading(false);
      setError("missing");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void api<{ proposal: OwnedProposal }>(`/api/proposals/${id}/mine`, {
      headers: { "X-Proposal-Owner-Token": token },
    })
      .then((data) => {
        if (cancelled) return;
        setProposal(data.proposal);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        if (reason instanceof ApiError && reason.status === 404) setError("missing");
        else setError("load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  if (!token || error === "missing") {
    return <NotFound />;
  }

  if (loading) return <LoadingState rows={2} />;

  if (error === "load" || !proposal) {
    return <ErrorState message="제안을 불러오지 못했어요." onRetry={() => window.location.reload()} />;
  }

  const pending = proposal.status === "pending";

  return (
    <div className="stack proposal-mine">
      <Panel>
        <p className="ui-kicker">{pending ? "승인 대기 중" : STATUS_LABEL[proposal.status]}</p>
        <h1>{proposal.title}</h1>
        {pending ? (
          <p className="ui-lede">운영자 확인이 끝나면 광장에 공개돼요. 이 링크는 제안하신 분만 볼 수 있어요.</p>
        ) : (
          <p className="ui-lede">광장에 공개된 제안이에요.</p>
        )}
        {pending ? null : (
          <p>
            <Link to={`/?highlight=${proposal.id}`}>광장에서 보기</Link>
          </p>
        )}
        <p>
          <Link to="/">광장으로</Link>
        </p>
      </Panel>
      {pending ? <EmptyState>승인되면 여기에서도 광장 링크로 이어져요.</EmptyState> : null}
    </div>
  );
}
