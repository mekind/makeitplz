import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  isFeaturedLaunchCandidate,
  OPERATOR_EXAMPLE_LABEL,
  OPERATOR_LABEL,
  PLAZA_LEDE,
} from "@shared/copy";
import { formatKst } from "@shared/week";
import type { HomeResponse, ProposalView } from "@shared/types";
import { api } from "@/lib/api";
import { explainApiError } from "@/lib/errors";
import { useLab } from "@/lib/lab";
import { useToast } from "@/lib/toast";
import { getTurnstileToken } from "@/lib/turnstile";
import { Countdown } from "@/components/Countdown";
import { OperatorBadge } from "@/components/OperatorBadge";
import { RulesBanner } from "@/components/RulesBanner";
import { StatusBadge } from "@/components/StatusBadge";

type Filter = "all" | "voting" | "winner" | "shipped" | "impossible";
type Sort = "votes" | "new";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "voting", label: "투표 중" },
  { id: "winner", label: "이번 주 1등" },
  { id: "shipped", label: "배포 완료" },
  { id: "impossible", label: "구현 불가" },
];

function sortProposals(list: ProposalView[], sort: Sort): ProposalView[] {
  return [...list].sort((a, b) => {
    if (sort === "new") return b.createdAt.localeCompare(a.createdAt);
    return b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt);
  });
}

function voteLabel(voted: boolean, voteCount: number): string {
  if (voted) return "찜했어요 ✓";
  if (voteCount <= 0) return "이거요!";
  return `이거요! (${voteCount})`;
}

function scrollToCandidates(): void {
  const node = document.getElementById("candidates");
  node?.scrollIntoView({
    block: "start",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

export function Plaza() {
  const toast = useToast();
  const { appliedTheme } = useLab();
  const [home, setHome] = useState<HomeResponse | null>(null);
  const [votes, setVotes] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("votes");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [name, setName] = useState("");
  const [formExtra, setFormExtra] = useState(false);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const highlight = new URLSearchParams(window.location.search).get("highlight");

  async function load(): Promise<void> {
    const nextHome = await api<HomeResponse>("/api/home");
    setHome(nextHome);
    setError("");
    try {
      const me = await api<{ votes: string[] }>("/api/me");
      setVotes(new Set(me.votes));
    } catch {
      // /api/me 실패가 광장 전체를 깨지 않게 합니다.
      setVotes(new Set());
    }
  }

  useEffect(() => {
    void load().catch((reason: unknown) => {
      setError(explainApiError(reason, "광장을 불러오지 못했어요."));
    });
  }, []);

  useEffect(() => {
    if (!home) return;
    const delay = Date.parse(home.week.shipsAt) - Date.now();
    if (delay < 0 || delay > 12 * 60 * 60 * 1000) return;
    const id = window.setTimeout(() => void load(), delay + 800);
    return () => window.clearTimeout(id);
  }, [home]);

  useEffect(() => {
    if (!highlight || !home) return;
    const node = document.getElementById(`proposal-${highlight}`);
    node?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [highlight, home]);

  const active = useMemo(() => sortProposals(home?.proposals ?? [], sort), [home, sort]);
  const excluded = home?.excluded ?? [];
  const visible = active.filter((item) => (filter === "all" ? true : item.status === filter));
  const showExcluded = filter === "all" || filter === "impossible";

  const { primary, moreSeeds } = useMemo(() => {
    // Only original seed-candidate-* ids fold under "더 보기".
    // Carried operator copies get new UUIDs and stay in the main list (with operatorMade badge).
    const seeds = visible.filter((item) => item.id.startsWith("seed-candidate-"));
    const main = visible.filter((item) => !item.id.startsWith("seed-candidate-"));
    const featured = seeds.filter((item) => isFeaturedLaunchCandidate(item.id));
    const rest = seeds.filter((item) => !isFeaturedLaunchCandidate(item.id));
    return { primary: [...main, ...featured], moreSeeds: rest };
  }, [visible]);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!home) return;
    setFormError("");
    setPending(true);
    try {
      const turnstileToken = await getTurnstileToken(home.turnstileSiteKey);
      const created = await api<{ pending: boolean; queued: boolean }>("/api/proposals", {
        method: "POST",
        body: JSON.stringify({ title, detail, proposerName: name, turnstileToken }),
      });
      setTitle("");
      setDetail("");
      setName("");
      setFormExtra(false);
      toast(created.pending ? "검토 후 광장에 공개돼요." : created.queued ? "다음 주 광장에 올려 둘게요." : "광장에 올라갔어요.");
      await load();
    } catch (reason) {
      setFormError(explainApiError(reason, "올리지 못했어요."));
    } finally {
      setPending(false);
    }
  }

  async function onVote(proposal: ProposalView): Promise<void> {
    if (!home || !home.week.voteOpen || proposal.status !== "voting") return;
    const was = votes.has(proposal.id);
    const delta = was ? -1 : 1;
    setVotes((current) => {
      const next = new Set(current);
      if (was) next.delete(proposal.id);
      else next.add(proposal.id);
      return next;
    });
    setHome((current) =>
      current
        ? {
            ...current,
            proposals: current.proposals.map((item) =>
              item.id === proposal.id ? { ...item, voteCount: Math.max(0, item.voteCount + delta) } : item,
            ),
          }
        : current,
    );
    try {
      const turnstileToken = await getTurnstileToken(home.turnstileSiteKey);
      const result = await api<{ voted: boolean; voteCount: number }>(`/api/proposals/${proposal.id}/vote`, {
        method: "POST",
        body: JSON.stringify({ turnstileToken }),
      });
      setVotes((current) => {
        const next = new Set(current);
        if (result.voted) next.add(proposal.id);
        else next.delete(proposal.id);
        return next;
      });
      setHome((current) =>
        current
          ? {
              ...current,
              proposals: current.proposals.map((item) => (item.id === proposal.id ? { ...item, voteCount: result.voteCount } : item)),
            }
          : current,
      );
    } catch (reason) {
      toast(explainApiError(reason, "투표하지 못했어요."));
      await load();
    }
  }

  async function onShare(id: string): Promise<void> {
    const url = `${window.location.origin}/p/${id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("공유 링크를 복사했어요.");
    } catch {
      toast(url);
    }
  }

  async function onReport(id: string): Promise<void> {
    if (!home) return;
    setReporting(null);
    try {
      const turnstileToken = await getTurnstileToken(home.turnstileSiteKey);
      const result = await api<{ blinded: boolean }>(`/api/proposals/${id}/report`, {
        method: "POST",
        body: JSON.stringify({ turnstileToken }),
      });
      toast(result.blinded ? "신고가 모여 제안이 가려졌어요." : "신고했어요.");
      await load();
    } catch (reason) {
      toast(explainApiError(reason, "신고하지 못했어요."));
    }
  }

  if (error) {
    return (
      <div className="error-box">
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => void load()}>
          다시 불러오기
        </button>
      </div>
    );
  }

  if (!home) {
    return (
      <div className="stack">
        <div className="skeleton hero-skeleton" />
        <div className="skeleton card-skeleton" />
        <div className="skeleton card-skeleton" />
      </div>
    );
  }

  const votingOpen = active.filter((item) => item.status === "voting");
  const hasAnyVotes = votingOpen.some((item) => item.voteCount > 0);
  const leader =
    home.week.voteOpen && !home.pendingTie && sort === "votes" && hasAnyVotes
      ? votingOpen.find((item) => item.voteCount > 0)
      : undefined;
  const phaseCopy =
    home.buildPhase === "voting"
      ? "이번 주 빌드 · 투표 진행 중"
      : home.buildPhase === "tie"
        ? "이번 주 빌드 · 동점, 운영자 선택 대기"
        : home.buildPhase === "pending_leader"
          ? "이번 주 빌드 · 투표 마감, 1등 반영 전"
          : home.buildPhase === "winner"
            ? "이번 주 빌드 · 1등 확정, 일요일 배포"
            : home.buildPhase === "shipped"
              ? "이번 주 빌드 · 1등 배포 완료"
              : "이번 주 빌드 · 유효 표가 없어 1등을 정하지 않았어요";

  return (
    <div className="stack plaza">
      <section className="hero">
        <div>
          <Countdown shipsAt={home.week.shipsAt} />
          <p className="kicker">PLAZA · {home.week.label}</p>
          <h1>
            말만 해요.
            <br />
            <em>일요일에 만들어요.</em>
          </h1>
          <p className="lede">{PLAZA_LEDE}</p>
          <div className="hero-cta">
            <button type="button" className="btn btn-primary" onClick={scrollToCandidates}>
              이번 주 후보 투표하기
            </button>
          </div>
        </div>
        <img
          className="hero-lockup"
          src={appliedTheme === "dark" ? "/brand/lockup-dark.svg" : "/brand/lockup-light.svg"}
          alt="MakeItPlz 만들어주세요. 말만 해요. 일요일에 만들어요."
        />
      </section>

      <form className="propose plaza-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          <span className="sr-only">제안</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={40}
            required
            placeholder="이번 주에 뭐가 있으면 좋겠어요?"
            disabled={home.settings.writesFrozen || pending}
          />
        </label>
        {formExtra ? (
          <>
            <label>
              <span className="sr-only">설명</span>
              <input
                value={detail}
                onChange={(event) => setDetail(event.target.value)}
                maxLength={140}
                placeholder="조금만 더 설명해도 좋아요 (선택)"
                disabled={home.settings.writesFrozen || pending}
              />
            </label>
            <label>
              <span className="sr-only">닉네임</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={16}
                placeholder="닉네임 · 비우면 익명"
                disabled={home.settings.writesFrozen || pending}
              />
            </label>
          </>
        ) : (
          <button type="button" className="textish propose-more" onClick={() => setFormExtra(true)}>
            설명·닉네임 더 적기
          </button>
        )}
        <div className="propose-row">
          <button className="btn btn-primary" type="submit" disabled={home.settings.writesFrozen || pending}>
            {pending ? "올리는 중" : "+ 이거 만들어주세요"}
          </button>
        </div>
        {home.turnstileSiteKey ? (
          <p className="turnstile-hint">제안·투표·신고 전에 사람 확인(Turnstile)이 잠깐 뜰 수 있어요. 막히면 새로고침 후 다시 시도해 주세요.</p>
        ) : null}
        {home.settings.writesFrozen ? <p className="note">지금은 제안과 투표를 잠시 멈춰 두었어요.</p> : null}
        {!home.week.voteOpen && !home.settings.writesFrozen ? <p className="note">투표는 마감됐어요. 지금 남기면 다음 주 광장에 올라가요.</p> : null}
        {home.settings.requireApproval ? <p className="note">지금은 확인 후 공개돼요.</p> : null}
        {formError ? <p className="form-error" role="alert">{formError}</p> : null}
      </form>

      <div className="plaza-rules">
        <RulesBanner />
      </div>

      <div id="candidates" className="candidates-anchor">
        <div className="build-bar">
          <span className="dot" aria-hidden="true" />
          <span>{phaseCopy}</span>
          <span className="mono">금 23:59 마감</span>
        </div>
        <div className="toolbar">
          <div className="chips" role="tablist" aria-label="상태">
            {FILTERS.map((item) => (
              <button key={item.id} type="button" className={filter === item.id ? "chip on" : "chip"} onClick={() => setFilter(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="sort-toggle" role="group" aria-label="정렬">
            <button type="button" className={sort === "votes" ? "on" : ""} onClick={() => setSort("votes")}>
              인기순
            </button>
            <button type="button" className={sort === "new" ? "on" : ""} onClick={() => setSort("new")}>
              최신순
            </button>
          </div>
        </div>

        {filter !== "impossible" ? (
          <div className="stack">
            {primary.length === 0 && moreSeeds.length === 0 ? <p className="empty">아직 이 상태의 제안이 없어요.</p> : null}
            {primary.map((proposal, index) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                rank={index + 1}
                voted={votes.has(proposal.id)}
                lead={leader?.id === proposal.id && (filter === "all" || filter === "voting")}
                highlight={highlight === proposal.id}
                voteOpen={home.week.voteOpen}
                reporting={reporting === proposal.id}
                onVote={() => void onVote(proposal)}
                onShare={() => void onShare(proposal.id)}
                onAskReport={() => setReporting(proposal.id)}
                onReport={() => void onReport(proposal.id)}
                onCancelReport={() => setReporting(null)}
              />
            ))}
            {moreSeeds.length > 0 ? (
              <details className="seed-more">
                <summary>운영자 예시 더 보기 ({moreSeeds.length})</summary>
                <div className="stack">
                  {moreSeeds.map((proposal, index) => (
                    <ProposalCard
                      key={proposal.id}
                      proposal={proposal}
                      rank={primary.length + index + 1}
                      voted={votes.has(proposal.id)}
                      lead={leader?.id === proposal.id && (filter === "all" || filter === "voting")}
                      highlight={highlight === proposal.id}
                      voteOpen={home.week.voteOpen}
                      reporting={reporting === proposal.id}
                      onVote={() => void onVote(proposal)}
                      onShare={() => void onShare(proposal.id)}
                      onAskReport={() => setReporting(proposal.id)}
                      onReport={() => void onReport(proposal.id)}
                      onCancelReport={() => setReporting(null)}
                    />
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        ) : null}

        {showExcluded ? (
          <details className="excluded" open={filter === "impossible" || excluded.some((item) => item.id === highlight)}>
            <summary>제외된 제안 보기 ({excluded.length})</summary>
            {excluded.length === 0 ? <p className="muted">이번 주 제외된 제안은 없어요.</p> : null}
            {excluded.map((proposal) => (
              <article key={proposal.id} id={`proposal-${proposal.id}`} className={highlight === proposal.id ? "proposal highlight" : "proposal"}>
                <div className="proposal-main">
                  <div className="proposal-top">
                    <h3>{proposal.title}</h3>
                    <StatusBadge proposal={proposal} />
                  </div>
                  {proposal.detail ? <p className="detail">{proposal.detail}</p> : null}
                  <p className="meta">
                    {proposal.operatorMade ? (
                      <>
                        <OperatorBadge /> {OPERATOR_EXAMPLE_LABEL}
                      </>
                    ) : (
                      <>제안 @{proposal.proposerName}</>
                    )}
                  </p>
                  {proposal.impossibleComment ? <p className="note">{proposal.impossibleComment}</p> : null}
                </div>
              </article>
            ))}
          </details>
        ) : null}
      </div>
    </div>
  );
}

function ProposalCard({
  proposal,
  rank,
  voted,
  lead,
  highlight,
  voteOpen,
  reporting,
  onVote,
  onShare,
  onAskReport,
  onReport,
  onCancelReport,
}: {
  proposal: ProposalView;
  rank: number;
  voted: boolean;
  lead: boolean;
  highlight: boolean;
  voteOpen: boolean;
  reporting: boolean;
  onVote: () => void;
  onShare: () => void;
  onAskReport: () => void;
  onReport: () => void;
  onCancelReport: () => void;
}) {
  const canVote = voteOpen && proposal.status === "voting";
  return (
    <article id={`proposal-${proposal.id}`} className={highlight ? "proposal highlight" : "proposal"}>
      <div className="proposal-rank mono">{String(rank).padStart(2, "0")}</div>
      <div className="proposal-main">
        <div className="proposal-top">
          <h3>{proposal.title}</h3>
          <StatusBadge proposal={proposal} lead={lead && proposal.voteCount > 0} />
        </div>
        {proposal.detail ? <p className="detail">{proposal.detail}</p> : null}
        <p className="meta">
          {proposal.operatorMade ? (
            <>
              <OperatorBadge /> {OPERATOR_EXAMPLE_LABEL} · <time dateTime={proposal.createdAt}>{formatKst(proposal.createdAt)}</time>
            </>
          ) : (
            <>
              제안 @{proposal.proposerName || OPERATOR_LABEL} · <time dateTime={proposal.createdAt}>{formatKst(proposal.createdAt)}</time>
            </>
          )}
        </p>
      </div>
      <div className="proposal-actions">
        <button type="button" className={voted ? "vote on" : "vote"} aria-pressed={voted} disabled={!canVote} onClick={onVote}>
          {voteLabel(voted, proposal.voteCount)}
        </button>
        {voted && proposal.voteCount > 0 ? <span className="mono tally">{proposal.voteCount}</span> : null}
        <button type="button" className="textish" onClick={onShare}>
          공유
        </button>
        {reporting ? (
          <span className="report-confirm">
            신고할까요?
            <button type="button" onClick={onReport}>
              신고
            </button>
            <button type="button" onClick={onCancelReport}>
              취소
            </button>
          </span>
        ) : (
          <button type="button" className="textish" onClick={onAskReport}>
            신고
          </button>
        )}
      </div>
    </article>
  );
}
