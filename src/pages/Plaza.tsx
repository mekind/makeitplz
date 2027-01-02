import { useEffect, useMemo, useRef, useState, type FormEvent, type Ref } from "react";
import { Link } from "react-router-dom";
import {
  OPERATOR_LABEL,
  PLAZA_EMPTY_COPY,
  PLAZA_LEDE,
  PLAZA_PREVIEW_BADGE,
  PROPOSAL_APPROVAL_COPY,
  PROPOSAL_TITLE_PLACEHOLDER,
} from "@shared/copy";
import { features } from "@/features/registry";
import { roundTheme, roundThemeNextNote } from "@shared/themes";
import { formatCloseClock, formatKstShort, formatShipClock, isPreLaunch, launchRoundNumber } from "@shared/week";
import type { HomeResponse, ProposalView } from "@shared/types";
import { ApiError, api } from "@/lib/api";
import { explainApiError } from "@/lib/errors";
import { reportVoteNetworkFailure } from "@/lib/referral";
import { writeOwnerToken } from "@/lib/ownerToken";
import { isAllZeroRound, leadingVoteIds, plazaBoardLists, splitPlazaCandidates } from "@/lib/plazaList";
import { useToast } from "@/lib/toast";
import { getTurnstileToken } from "@/lib/turnstile";
import { RulesBanner } from "@/components/RulesBanner";
import { BuildCard } from "@/components/BuildCard";
import { StatusBadge } from "@/components/StatusBadge";
import { StatusLine } from "@/components/StatusLine";
import {
  Badge,
  Board,
  BoardFoot,
  BoardHead,
  BoardRow,
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  LoadingState,
  OverflowMenu,
  Panel,
  Segment,
  Segmented,
  Tab,
  Tabs,
} from "@/ui";

type Filter = "all" | "voting" | "winner" | "shipped" | "impossible";
type Sort = "votes" | "new";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "voting", label: "투표 중" },
  { id: "winner", label: "이번 회차 1등" },
  { id: "shipped", label: "배포 완료" },
  { id: "impossible", label: "구현 불가" },
];

function sortProposals(list: ProposalView[], sort: Sort): ProposalView[] {
  return [...list].sort((a, b) => {
    if (sort === "new") return b.createdAt.localeCompare(a.createdAt);
    return b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt);
  });
}

export function Plaza() {
  const toast = useToast();
  const [home, setHome] = useState<HomeResponse | null>(null);
  const [votes, setVotes] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("votes");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [name, setName] = useState("");
  const [formExtra, setFormExtra] = useState(false);
  const [mobileFormOpen, setMobileFormOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [seedsOpen, setSeedsOpen] = useState(true);
  const [pendingShareNotice, setPendingShareNotice] = useState(false);
  const [submittedProposalId, setSubmittedProposalId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const pendingNoticeRef = useRef<HTMLDivElement>(null);
  const scrollPendingRef = useRef(false);
  const highlight = new URLSearchParams(window.location.search).get("highlight");

  async function load(): Promise<void> {
    const nextHome = await api<HomeResponse>("/api/home");
    setHome(nextHome);
    setError("");
    try {
      const me = await api<{ votes: string[] }>("/api/me");
      setVotes(new Set(me.votes));
    } catch {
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
    const delay = Date.parse(home.week.switchesAt) - Date.now();
    if (delay < 0 || delay > 12 * 60 * 60 * 1000) return;
    const id = window.setTimeout(() => void load(), delay + 800);
    return () => window.clearTimeout(id);
  }, [home]);

  const active = useMemo(() => sortProposals(home?.proposals ?? [], sort), [home, sort]);
  const excluded = home?.excluded ?? [];
  const visible = active.filter((item) => (filter === "all" ? true : item.status === filter));
  const showExcluded = filter === "all" || filter === "impossible";

  const { primary, moreSeeds } = useMemo(() => splitPlazaCandidates(visible, sort), [visible, sort]);

  useEffect(() => {
    if (!highlight || !home) return;
    if (moreSeeds.some((item) => item.id === highlight)) setSeedsOpen(true);
  }, [highlight, home, moreSeeds]);

  useEffect(() => {
    if (!highlight || !home) return;
    const node = document.getElementById(`proposal-${highlight}`);
    if (!node) return;
    node.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [highlight, home, seedsOpen, primary, moreSeeds]);

  useEffect(() => {
    if (!mobileFormOpen) return;
    titleInputRef.current?.focus();
  }, [mobileFormOpen]);

  useEffect(() => {
    if (!mobileFormOpen) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const revealForm = () => {
      const input = titleInputRef.current;
      const submit = input?.form?.querySelector<HTMLElement>('button[type="submit"]');
      if (!input || !submit) return;
      const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 56;
      const visibleTop = Math.max(viewport.offsetTop, headerBottom) + 8;
      const visibleBottom = viewport.offsetTop + viewport.height - 8;
      const submitRect = submit.getBoundingClientRect();
      if (submitRect.bottom > visibleBottom) {
        window.scrollBy(0, submitRect.bottom - visibleBottom);
      }
      const inputRect = input.getBoundingClientRect();
      if (inputRect.top < visibleTop) {
        window.scrollBy(0, inputRect.top - visibleTop);
      }
    };
    viewport.addEventListener("resize", revealForm);
    viewport.addEventListener("scroll", revealForm);
    revealForm();
    return () => {
      viewport.removeEventListener("resize", revealForm);
      viewport.removeEventListener("scroll", revealForm);
    };
  }, [mobileFormOpen]);

  useEffect(() => {
    if (!scrollPendingRef.current || !pendingShareNotice) return;
    const node = pendingNoticeRef.current;
    if (!node) return;
    scrollPendingRef.current = false;
    node.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [pendingShareNotice]);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!home) return;
    setFormError("");
    setPending(true);
    try {
      const turnstileToken = await getTurnstileToken(home.turnstileSiteKey);
      const created = await api<{
        pending: boolean;
        queued: boolean;
        proposal?: ProposalView;
        ownerToken?: string;
      }>("/api/proposals", {
        method: "POST",
        body: JSON.stringify({ title, detail, proposerName: name, turnstileToken }),
      });
      setTitle("");
      setDetail("");
      setName("");
      setFormExtra(false);
      setMobileFormOpen(false);
      if (created.proposal?.id && created.ownerToken) {
        writeOwnerToken(created.proposal.id, created.ownerToken);
        setSubmittedProposalId(created.proposal.id);
      } else {
        setSubmittedProposalId(created.proposal?.id ?? null);
      }
      const approvalCopy = home.settings.requireApproval ? PROPOSAL_APPROVAL_COPY.on : PROPOSAL_APPROVAL_COPY.off;
      if (created.pending) {
        scrollPendingRef.current = true;
        setPendingShareNotice(true);
        toast(approvalCopy);
      } else if (created.proposal) {
        setPendingShareNotice(false);
        if (!created.queued) {
          setHome((current) =>
            current
              ? {
                  ...current,
                  proposals: [created.proposal!, ...current.proposals.filter((item) => item.id !== created.proposal!.id)],
                }
              : current,
          );
        }
        const base = created.queued ? "다음 회차 광장에 올려 둘게요." : approvalCopy;
        const url = `${window.location.origin}/p/${created.proposal.id}`;
        try {
          await navigator.clipboard.writeText(url);
          toast(`${base} 공유 링크도 복사했어요.`);
        } catch {
          toast(base);
        }
      } else {
        setPendingShareNotice(false);
        toast(created.queued ? "다음 회차 광장에 올려 둘게요." : approvalCopy);
      }
      void load().catch(() => {
        /* keep optimistic row if refetch fails */
      });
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
    const previousHome = home;
    const previousVotes = new Set(votes);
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
    let voteRequested = false;
    try {
      const turnstileToken = await getTurnstileToken(home.turnstileSiteKey);
      voteRequested = true;
      const result = await api<{ voted: boolean; voteCount: number }>(`/api/proposals/${proposal.id}/vote`, {
        method: "POST",
        body: JSON.stringify({ turnstileToken }),
      });
      voteRequested = false;
      setVotes((current) => {
        const next = new Set(current);
        if (result.voted) next.add(proposal.id);
        else next.delete(proposal.id);
        return next;
      });
      const applyVoteCount = (current: HomeResponse | null): HomeResponse | null =>
        current
          ? {
              ...current,
              proposals: current.proposals.map((item) =>
                item.id === proposal.id ? { ...item, voteCount: result.voteCount } : item,
              ),
            }
          : current;
      setHome(applyVoteCount);
      const nextHome = await api<HomeResponse>("/api/home");
      const merged = applyVoteCount(nextHome) ?? nextHome;
      setHome(merged);
      if (result.voted) {
        const ranked = sortProposals(merged.proposals, "votes");
        const rank = ranked.findIndex((item) => item.id === proposal.id) + 1;
        const voteCount = ranked.find((item) => item.id === proposal.id)?.voteCount ?? result.voteCount;
        if (rank > 0) toast(`지금 ${rank}위 · ${voteCount}표`);
      }
    } catch (reason) {
      if (voteRequested && !(reason instanceof ApiError)) reportVoteNetworkFailure();
      setHome(previousHome);
      setVotes(previousVotes);
      toast(explainApiError(reason, "투표하지 못했어요."));
      try {
        await load();
      } catch {
        /* snapshot already restored */
      }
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

  async function onShareSite(): Promise<void> {
    const url = window.location.origin;
    try {
      await navigator.clipboard.writeText(url);
      toast("사이트 링크를 복사했어요.");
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
    return <ErrorState message={error} onRetry={() => void load()} />;
  }

  if (!home) {
    return <LoadingState rows={3} />;
  }

  const data = home;
  const prelaunch = isPreLaunch();
  const votingOpen = active.filter((item) => item.status === "voting");
  const leaders = sort === "votes" ? leadingVoteIds(votingOpen) : new Set<string>();
  const leadTied = leaders.size > 1;
  const showLead = (filter === "all" || filter === "voting") && sort === "votes";
  const scheduleNow = data.week.voteOpen ? "week" : data.buildPhase === "shipped" ? "ship" : "deadline";
  const roundNumber = launchRoundNumber(home.submission.weekId) ?? launchRoundNumber(home.week.id) ?? 1;
  const themeWeekId = roundTheme(home.week.id)
    ? home.week.id
    : prelaunch && roundTheme(home.submission.weekId)
      ? home.submission.weekId
      : null;
  const theme = themeWeekId ? roundTheme(themeWeekId) : null;
  const themeNextNote = themeWeekId ? roundThemeNextNote(themeWeekId) : null;
  const approvalHelper = home.settings.requireApproval ? PROPOSAL_APPROVAL_COPY.on : PROPOSAL_APPROVAL_COPY.off;
  const entryCopy = prelaunch
    ? "미리 남겨 둘 수 있어요."
    : !home.week.voteOpen && !home.settings.writesFrozen
      ? "다음 회차에 올라가요."
      : "한 줄로 남겨 주세요.";
  const entryCta = home.settings.writesFrozen
    ? "안내 보기"
    : !prelaunch && home.week.voteOpen
      ? "+ 기능 제안하기"
      : `${roundNumber}회차에 제안하기`;
  const allZeroVotes = isAllZeroRound(active);
  const { boardPrimary, boardMoreSeeds } = plazaBoardLists(primary, moreSeeds, allZeroVotes, sort);
  const titlePlaceholder = PROPOSAL_TITLE_PLACEHOLDER;
  const emptyRound = active.length === 0;
  const previewFeatures = features.filter((feature) => feature.week === 0 && feature.operatorMade);

  function freezeNotes() {
    return (
      <>
        {data.settings.writesFrozen ? (
          <p className="note plaza-notice">지금은 제안과 투표를 잠시 멈춰 두었어요.</p>
        ) : null}
        {!prelaunch && !data.week.voteOpen && !data.settings.writesFrozen ? (
          <p className="note plaza-notice">이번 회차 투표는 마감됐어요. 지금 남기면 다음 회차 광장에 올라가요.</p>
        ) : null}
      </>
    );
  }

  function pendingBlock() {
    if (!pendingShareNotice && !submittedProposalId) return null;
    return (
      <div className="pending-share-notice" role="status">
        <p>
          {pendingShareNotice
            ? `${PROPOSAL_APPROVAL_COPY.on}. 승인되면 제안 링크를 공유할 수 있어요.`
            : PROPOSAL_APPROVAL_COPY.off}
        </p>
        {submittedProposalId ? (
          <Link className="ui-btn ui-btn--soft" to={`/p/${submittedProposalId}`}>
            내 제안 확인
          </Link>
        ) : null}
        {pendingShareNotice ? (
          <Button variant="ghost" type="button" onClick={() => void onShareSite()}>
            사이트 링크 공유
          </Button>
        ) : null}
      </div>
    );
  }

  const formFields = (titleRef?: Ref<HTMLInputElement>) => (
    <>
      <Field
        ref={titleRef}
        label="제안"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={40}
        required
        placeholder={titlePlaceholder}
        disabled={home.settings.writesFrozen || pending}
      />
      <p className="note">{entryCopy}</p>
      {formExtra ? (
        <>
          <Field
            label="설명"
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            maxLength={140}
            placeholder="조금만 더 설명해도 좋아요 (선택)"
            disabled={home.settings.writesFrozen || pending}
          />
          <Field
            label="닉네임"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={16}
            placeholder="닉네임 · 비우면 익명"
            disabled={home.settings.writesFrozen || pending}
          />
        </>
      ) : (
        <button type="button" className="ui-btn ui-btn--soft" onClick={() => setFormExtra(true)}>
          + 설명·닉네임 더 적기
        </button>
      )}
      <Button variant="primary" type="submit" disabled={home.settings.writesFrozen || pending}>
        {pending ? "올리는 중" : "이거 만들어주세요"}
      </Button>
      {theme ? <p className="note form-theme-hint">이번 회차 주제: {theme}</p> : null}
      {home.turnstileSiteKey ? <p className="turnstile-hint">가끔 사람 확인 창이 잠깐 뜰 수 있어요.</p> : null}
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}
    </>
  );

  return (
    <div className="plaza-layout">
      <section className="plaza-hero">
        <StatusLine week={home.week} buildPhase={home.buildPhase} />
        {theme ? <p className="round-theme">이번 회차 주제: {theme}</p> : null}
        {themeNextNote ? <p className="round-theme-next">{themeNextNote}</p> : null}
        <h1 className="hero-title">
          이 사이트, <em>다음엔 뭘 붙일까요?</em>
        </h1>
        <p className="ui-lede">{PLAZA_LEDE}</p>
        <div className="propose-mobile-slot">
          {mobileFormOpen ? (
            <form className="propose-mobile" onSubmit={(event) => void onSubmit(event)}>
              {formFields(titleInputRef)}
              <p className="note">{approvalHelper}</p>
              <button type="button" className="ui-btn ui-btn--soft" onClick={() => setMobileFormOpen(false)}>
                접기
              </button>
            </form>
          ) : (
            <div className="propose-cta">
              <Button
                variant="primary"
                className="propose-cta-btn"
                aria-expanded={mobileFormOpen}
                onClick={() => setMobileFormOpen(true)}
              >
                {entryCta}
              </Button>
              <p className="propose-cta-note">한 줄이면 충분해요. 운영자 확인 후 광장에 공개돼요.</p>
            </div>
          )}
        </div>
        <RulesBanner />
      </section>

      {(home.settings.writesFrozen || (!prelaunch && !home.week.voteOpen && !home.settings.writesFrozen)) && (
        <div className="plaza-notices plaza-notices-mobile" aria-live="polite">
          {freezeNotes()}
        </div>
      )}

      {pendingShareNotice ? (
        <div className="plaza-notices plaza-notices-mobile" ref={pendingNoticeRef}>
          {pendingBlock()}
        </div>
      ) : null}

      {(home.previousBuilds ?? (home.previousBuild ? [home.previousBuild] : [])).map((build) => (
        <BuildCard key={build.weekId} build={build} currentWeekId={home.week.id} />
      ))}

      <Board aria-label="이번 회차 후보" id="candidates">
        <BoardHead>
          <h2>
            이번 회차 후보<span className="count">{active.length}</span>
          </h2>
          {emptyRound ? null : (
            <Segmented label="정렬">
              <Segment active={sort === "votes"} onClick={() => setSort("votes")}>
                인기순
              </Segment>
              <Segment active={sort === "new"} onClick={() => setSort("new")}>
                최신순
              </Segment>
            </Segmented>
          )}
        </BoardHead>

        {emptyRound ? (
          <div className="plaza-empty">
            <EmptyState>{PLAZA_EMPTY_COPY}</EmptyState>
            <div className="feature-list">
              {previewFeatures.map((feature) => (
                <Link key={feature.id} className="feature-card" to={`/gallery/${feature.id}`}>
                  <strong>{feature.title}</strong>
                  <span>{feature.blurb}</span>
                  <span className="meta">
                    <Badge tone="operator">{PLAZA_PREVIEW_BADGE}</Badge>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        {!emptyRound && allZeroVotes && filter !== "impossible" ? (
          <p className="all-zero-banner" role="status">
            아직 모두 0표예요. 첫 표를 골라 주세요!
          </p>
        ) : null}

        {emptyRound ? null : (
          <Tabs label="상태">
            {FILTERS.map((item) => (
              <Tab key={item.id} active={filter === item.id} onClick={() => setFilter(item.id)}>
                {item.label}
              </Tab>
            ))}
          </Tabs>
        )}

        {!emptyRound && filter !== "impossible" ? (
          <div className="board-rows">
            {boardPrimary.length === 0 && boardMoreSeeds.length === 0 ? <EmptyState>아직 이 상태의 제안이 없어요.</EmptyState> : null}
            {boardPrimary.map((proposal, index) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                rank={index + 1}
                showRank={sort === "votes"}
                voted={votes.has(proposal.id)}
                lead={showLead && leaders.has(proposal.id)}
                tied={leadTied}
                highlight={highlight === proposal.id}
                voteOpen={home.week.voteOpen && !home.settings.writesFrozen}
                reporting={reporting === proposal.id}
                onVote={() => void onVote(proposal)}
                onShare={() => void onShare(proposal.id)}
                onAskReport={() => setReporting(proposal.id)}
                onReport={() => void onReport(proposal.id)}
                onCancelReport={() => setReporting(null)}
              />
            ))}
          </div>
        ) : null}

        {emptyRound ? null : (
        <BoardFoot>
          {boardMoreSeeds.length > 0 && filter !== "impossible" ? (
            <details open={seedsOpen} onToggle={(event) => setSeedsOpen((event.target as HTMLDetailsElement).open)}>
              <summary>
                <span>운영자 예시 {boardMoreSeeds.length}개 더 보기</span>
                <IconChevronDown />
              </summary>
              <div className="board-rows">
                {boardMoreSeeds.map((proposal, index) => (
                  <ProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    rank={boardPrimary.length + index + 1}
                    showRank={sort === "votes"}
                    voted={votes.has(proposal.id)}
                    lead={showLead && leaders.has(proposal.id)}
                    tied={leadTied}
                    highlight={highlight === proposal.id}
                    voteOpen={home.week.voteOpen && !home.settings.writesFrozen}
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

          {showExcluded ? (
            <details open={filter === "impossible" || excluded.some((item) => item.id === highlight)}>
              <summary>
                <span>제외된 제안 보기 ({excluded.length})</span>
                <IconChevronDown />
              </summary>
              <div className="board-rows">
                {excluded.length === 0 ? <p className="muted" style={{ padding: "14px 16px" }}>이번 회차 제외된 제안은 없어요.</p> : null}
                {excluded.map((proposal) => (
                  <article key={proposal.id} id={`proposal-${proposal.id}`} className={highlight === proposal.id ? "ui-row is-highlight" : "ui-row"}>
                    <div className="ui-rank" aria-hidden="true">
                      —
                    </div>
                    <div>
                      <div className="ui-title-line">
                        <h3>{proposal.title}</h3>
                        <StatusBadge proposal={proposal} />
                      </div>
                      {proposal.detail ? <p className="ui-detail">{proposal.detail}</p> : null}
                      <div className="ui-meta">
                        {proposal.operatorMade ? <Badge tone="operator">운영자 예시</Badge> : <span className="ui-meta-who">@{proposal.proposerName}</span>}
                      </div>
                      {proposal.impossibleComment ? <p className="note">{proposal.impossibleComment}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
            </details>
          ) : null}
        </BoardFoot>
        )}
      </Board>

      <aside className="plaza-side plaza-side-desktop">
        <Panel className="propose-panel">
          <form className="propose" onSubmit={(event) => void onSubmit(event)}>
            <h2>기능 제안하기</h2>
            <p className="sub">한 줄이면 충분해요. {approvalHelper}</p>
            {(home.settings.writesFrozen || (!prelaunch && !home.week.voteOpen && !home.settings.writesFrozen)) && (
              <div className="plaza-notices" aria-live="polite">
                {freezeNotes()}
              </div>
            )}
            {pendingBlock()}
            {formFields()}
          </form>
        </Panel>

        <Panel className="schedule">
          <h3>이번 회차 일정</h3>
          <ol>
            <li className={scheduleNow === "week" ? "is-now" : undefined}>
              <b>토–금</b>
              <span>제안·투표</span>
            </li>
            <li className={scheduleNow === "deadline" ? "is-now" : undefined}>
              <b>금 {formatCloseClock()} KST</b>
              <span>마감, 다음 회차 시작</span>
            </li>
            <li className={scheduleNow === "ship" ? "is-now" : undefined}>
              <b>다음 주 목 {formatShipClock()} KST</b>
              <span>배포 목표</span>
            </li>
            <li>
              <b>그 주 금 {formatCloseClock()} KST</b>
              <span>최종 기한</span>
            </li>
          </ol>
        </Panel>
      </aside>
    </div>
  );
}

function ProposalCard({
  proposal,
  rank,
  showRank,
  voted,
  lead,
  tied,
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
  showRank: boolean;
  voted: boolean;
  lead: boolean;
  tied: boolean;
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
  const isLead = lead && proposal.voteCount > 0;
  const voteLabel = voted
    ? proposal.voteCount > 0
      ? `투표함, ${proposal.voteCount}표`
      : "투표함"
    : proposal.voteCount > 0
      ? `이거요! 투표 ${proposal.voteCount}`
      : "이거요!";

  return (
    <BoardRow id={`proposal-${proposal.id}`} lead={isLead} highlight={highlight}>
      <div className="ui-rank mono" aria-hidden={!showRank}>
        {showRank ? String(rank).padStart(2, "0") : ""}
      </div>
      <div>
        <div className="ui-title-line">
          <h3>{proposal.title}</h3>
          <StatusBadge proposal={proposal} lead={isLead} tied={tied && isLead} />
        </div>
        {proposal.detail ? <p className="ui-detail">{proposal.detail}</p> : null}
        <div className="ui-meta">
          {proposal.operatorMade ? (
            <Badge tone="operator">운영자 예시</Badge>
          ) : (
            <span className="ui-meta-who">@{proposal.proposerName || OPERATOR_LABEL}</span>
          )}
          <time dateTime={proposal.createdAt}>{formatKstShort(proposal.createdAt)}</time>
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
            <OverflowMenu
              label="공유·신고 더보기"
              actions={[
                { id: "share", label: "공유", onSelect: onShare },
                { id: "report", label: "신고", onSelect: onAskReport, danger: true },
              ]}
            />
          )}
        </div>
      </div>
      <button
        type="button"
        className={voted ? "ui-btn ui-btn--vote is-on" : "ui-btn ui-btn--vote"}
        aria-pressed={voted}
        aria-label={voteLabel}
        disabled={!canVote}
        onClick={onVote}
      >
        {voted ? <IconCheck className="ui-vote-icon" width={14} height={14} /> : <IconArrowUp className="ui-vote-icon" width={14} height={14} />}
        <span className="ui-vote-l">{voted ? "투표함" : "이거요!"}</span>
        {proposal.voteCount > 0 ? <span className="ui-vote-n">{proposal.voteCount}</span> : null}
      </button>
    </BoardRow>
  );
}
