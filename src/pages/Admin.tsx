import { useEffect, useMemo, useState } from "react";
import {
  IMPOSSIBLE_REASONS,
  STATUS_LABEL,
  type AdminBuildItem,
  type GuestbookStatus,
  type ImpossibleReasonId,
  type PendingTie,
  type ProposalAdmin,
  type ProposalStatus,
  type PublicSettings,
} from "@shared/types";
import { formatKst, formatKstMdDowTime } from "@shared/week";
import { ReferralStats } from "@/components/ReferralStats";
import { features as featureCatalog } from "@/features/registry";
import { ApiError, api, writeAdminToken } from "@/lib/api";
import { useToast } from "@/lib/toast";

interface GuestbookRow {
  id: string;
  nickname: string;
  message: string;
  hidden: boolean;
  status: GuestbookStatus;
  createdAt: string;
}

interface AuditRow {
  id: number;
  action: string;
  targetId: string | null;
  detail: string | null;
  createdAt: string;
}

interface Overview {
  devBypass: boolean;
  settings: PublicSettings;
  featureOffIds?: string[];
  pendingTies: PendingTie[];
  builds?: AdminBuildItem[];
  proposals: ProposalAdmin[];
  guestbook: GuestbookRow[];
  audit: AuditRow[];
  ops?: {
    days: string[];
    visits: { id: string; days: { day: string; count: number }[] }[];
    voteFailures: {
      kinds: { kind: string; count: number }[];
      recent: { kind: string; createdAt: string }[];
    };
  };
}

const GUESTBOOK_STATUS_LABEL: Record<GuestbookStatus, string> = {
  pending: "승인 대기",
  published: "공개",
  rejected: "거부",
};

export function Admin() {
  const toast = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ProposalStatus | "all">("all");
  const [reason, setReason] = useState<ImpossibleReasonId>("time");
  const [comment, setComment] = useState("");
  const [target, setTarget] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [locked, setLocked] = useState(false);
  const [featureIds, setFeatureIds] = useState<Record<string, string>>({});
  const [tieReasons, setTieReasons] = useState<Record<string, string>>({});

  /**
   * 개요만 불러옵니다. 시드·이월은 서버가 사전 런칭 주를 건너뛰며,
   * /admin 진입만으로 rollover를 돌리지 않습니다(닫힌 런칭 회차는 아래 버튼으로).
   */
  async function load(fromSubmit = false): Promise<void> {
    try {
      const next = await api<Overview>("/api/admin/overview");
      setData(next);
      setError("");
      setLocked(false);
    } catch (reasonError) {
      if (reasonError instanceof ApiError && reasonError.status === 401 && (fromSubmit || !data)) {
        setLocked(true);
        setError(fromSubmit ? "토큰이 맞지 않아요." : "");
        if (!fromSubmit) return;
      } else if (!(reasonError instanceof ApiError && reasonError.status === 401)) {
        setError(reasonError instanceof ApiError ? reasonError.message : "관리 화면을 열지 못했어요.");
      }
      throw reasonError;
    }
  }

  async function runRollover(): Promise<void> {
    if (
      !window.confirm(
        "시드·닫힌 런칭 회차 이월을 실행할까요? 사전 런칭 주는 서버에서 건너뜁니다.",
      )
    ) {
      return;
    }
    try {
      await api("/api/admin/rollover", { method: "POST", body: "{}" });
      toast("시드·이월을 반영했어요.");
      await load();
    } catch (reasonError) {
      toast(reasonError instanceof ApiError ? reasonError.message : "이월에 실패했어요.");
    }
  }

  useEffect(() => {
    void load().catch(() => {
      // load() already stores the lock or error state for the first paint.
    });
  }, []);

  async function run(path: string, body?: unknown): Promise<void> {
    try {
      const result = await api<{ proposal?: ProposalAdmin; placedInWeekId?: string; relocated?: boolean }>(
        path,
        { method: "POST", body: JSON.stringify(body ?? {}) },
      );
      if (result?.relocated && result.placedInWeekId) {
        toast(`승인했어요. ${result.placedInWeekId} 주 후보로 올렸어요.`);
      } else {
        toast("반영했어요.");
      }
      setTarget(null);
      await load();
    } catch (reasonError) {
      toast(reasonError instanceof ApiError ? reasonError.message : "처리하지 못했어요.");
    }
  }

  const proposals = useMemo(() => {
    const needle = query.trim();
    return (data?.proposals ?? []).filter((item) => {
      if (status !== "all" && item.status !== status) return false;
      if (!needle) return true;
      return item.title.includes(needle) || item.proposerName.includes(needle);
    });
  }, [data, query, status]);

  const pendingProposals = useMemo(
    () => (data?.proposals ?? []).filter((item) => item.status === "pending"),
    [data],
  );
  const pendingGuestbook = useMemo(
    () => (data?.guestbook ?? []).filter((item) => item.status === "pending"),
    [data],
  );
  const pendingTieWeekIds = useMemo(
    () => new Set((data?.pendingTies ?? []).map((tie) => tie.weekId)),
    [data],
  );

  if ((locked || error) && !data) {
    return (
      <div className="page-head">
        <p className="kicker">ADMIN</p>
        <h1>관리</h1>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <p className="muted">관리자만 들어올 수 있어요.</p>
        <form
          className="propose"
          onSubmit={(event) => {
            event.preventDefault();
            writeAdminToken(token.trim());
            void load(true).catch(() => {
              // Wrong token and other submit failures are already shown on the lock screen.
            });
          }}
        >
          <label>
            <span className="sr-only">관리자 토큰</span>
            <input value={token} onChange={(event) => setToken(event.target.value)} type="password" autoComplete="off" placeholder="관리자 토큰" />
          </label>
          <button className="btn btn-primary" type="submit">
            토큰으로 열기
          </button>
        </form>
      </div>
    );
  }

  if (!data) return <div className="skeleton card-skeleton" />;

  return (
    <div className="stack admin">
      <header className="page-head">
        <p className="kicker">ADMIN</p>
        <h1>관리</h1>
        <p className="muted">시드·닫힌 런칭 회차 이월은 필요할 때만 실행하세요. 사전 런칭 주(launchDate 이전)는 서버에서 건너뜁니다.</p>
        <button className="btn btn-primary" type="button" onClick={() => void runRollover()}>
          시드·이월 실행
        </button>
      </header>
      {data.devBypass ? <p className="admin-banner">로컬 개발용 우회가 켜져 있어요.</p> : null}

      {(data.pendingTies ?? []).length > 0 ? (
        <section className="stack tie-queue" aria-label="동점 대기">
          <h2>동점 대기</h2>
          <p className="admin-banner tie-banner">
            투표 마감 후 1·2등 표 차이가 2표 이내예요. 후보를 고르고 공개 이유를 적으면 그 회차가 확정되고 차순위가 이월됩니다.
          </p>
          {(data.pendingTies ?? []).map((tie) => (
            <article key={tie.weekId} className="tie-week">
              <div className="proposal-top">
                <h3>{tie.weekLabel}</h3>
                <span className="badge voting mono">{tie.topVotes}표 근접 · {tie.candidates.length}명</span>
              </div>
              <label className="tie-reason-field">
                <span>공개 선정 이유 (필수)</span>
                <input
                  value={tieReasons[tie.weekId] ?? ""}
                  onChange={(event) =>
                    setTieReasons((current) => ({ ...current, [tie.weekId]: event.target.value }))
                  }
                  maxLength={80}
                  placeholder="왜 이 후보를 골랐는지 짧게"
                />
              </label>
              <div className="stack">
                {tie.candidates.map((proposal) => (
                  <article key={proposal.id} className="proposal admin-card">
                    <div className="proposal-main">
                      <div className="proposal-top">
                        <h3>{proposal.title}</h3>
                        <span className="badge voting">근접 후보</span>
                      </div>
                      <p className="meta">
                        @{proposal.proposerName} · <span className="mono">{proposal.voteCount}</span>표
                      </p>
                      {proposal.detail ? <p className="detail">{proposal.detail}</p> : null}
                      <div className="admin-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() =>
                            void run(`/api/admin/proposals/${proposal.id}/winner`, {
                              pickReason: (tieReasons[tie.weekId] ?? "").trim(),
                            })
                          }
                        >
                          이 후보로 1등 확정
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section className="stack admin-builds" aria-label="제작 중인 1등">
        <h2>제작 중인 1등</h2>
        {(data.builds ?? []).length === 0 ? <p className="muted">지금 제작 중인 1등이 없어요.</p> : null}
        {(data.builds ?? []).map((build) => (
          <article key={build.weekId} className="proposal admin-card">
            <div className="proposal-main">
              <div className="proposal-top">
                <h3>{build.title ?? "1등 미정"}</h3>
                <span className={`badge ${build.overdue ? "impossible" : "winner"}`}>
                  {build.overdue
                    ? "마감 지남"
                    : build.fallback === "choosing"
                      ? "다음 순위 선택 중"
                      : build.phase === "tie"
                        ? "동점 대기"
                        : build.phase === "pending_leader"
                          ? "1등 반영 전"
                          : "제작 중"}
                </span>
              </div>
              <p className="meta">
                {build.weekLabel} · 목표 {formatKstMdDowTime(build.shipsAt)} · 마감 {formatKstMdDowTime(build.shipDeadlineAt)}
              </p>
              {build.excludedWinner ? (
                <p className="note">
                  제외: {build.excludedWinner.title}
                  {build.excludedWinner.reasonLabel ? ` · ${build.excludedWinner.reasonLabel}` : ""}
                  {build.excludedWinner.comment ? ` · ${build.excludedWinner.comment}` : ""}
                </p>
              ) : null}
              {build.proposalId ? (
                <form
                  className="impossible-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(`/api/admin/proposals/${build.proposalId}/ship`, {
                      featureId: featureIds[build.weekId] ?? "",
                    });
                  }}
                >
                  <input
                    value={featureIds[build.weekId] ?? ""}
                    onChange={(event) => setFeatureIds((current) => ({ ...current, [build.weekId]: event.target.value }))}
                    placeholder="feature id"
                    maxLength={64}
                  />
                  <button className="btn btn-primary" type="submit">
                    배포 완료
                  </button>
                </form>
              ) : null}
              {build.phase !== "tie" ? (
                <details>
                  <summary>차순위 후보</summary>
                  <div className="admin-actions">
                    {build.candidates
                      .filter((candidate) => candidate.status === "voting")
                      .map((candidate) => (
                        <button
                          key={candidate.id}
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            if (
                              !window.confirm(
                                `${candidate.title}을(를) 1등으로 올릴까요? 다음 주 이월 복사본이 투표 중이면 표는 남기고 이번 투표에서 뺍니다.`,
                              )
                            ) {
                              return;
                            }
                            void run(`/api/admin/proposals/${candidate.id}/winner`);
                          }}
                        >
                          {candidate.title} · {candidate.voteCount}표 · 1등
                        </button>
                      ))}
                  </div>
                </details>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      <section className="admin-switches">
        <button type="button" className={data.settings.writesFrozen ? "switch-row on" : "switch-row"} onClick={() => void run("/api/admin/settings", { writesFrozen: !data.settings.writesFrozen })}>
          <span>
            <strong>쓰기 동결</strong>
            <small>제안, 투표, 방명록을 잠시 멈춥니다.</small>
          </span>
        </button>
        <button type="button" className={data.settings.requireApproval ? "switch-row on" : "switch-row"} onClick={() => void run("/api/admin/settings", { requireApproval: !data.settings.requireApproval })}>
          <span>
            <strong>승인 후 공개</strong>
            <small>새 제안·방명록이 바로 공개되지 않습니다. 기본값은 꺼짐입니다.</small>
          </span>
        </button>
      </section>

      <section className="stack">
        <h2>주간 기능 킬 스위치</h2>
        <div className="admin-switches">
          {featureCatalog.map((feature) => {
            const off = (data.featureOffIds ?? []).includes(feature.id);
            return (
              <button
                key={feature.id}
                type="button"
                className={off ? "switch-row" : "switch-row on"}
                onClick={() => {
                  const nextOff = !off;
                  if (
                    !window.confirm(
                      nextOff
                        ? `"${feature.title}" 기능을 끌까요? 박물관에서 숨기고 API는 410을 돌려요.`
                        : `"${feature.title}" 기능을 다시 켤까요?`,
                    )
                  ) {
                    return;
                  }
                  void run(`/api/admin/features/${feature.id}`, { off: nextOff });
                }}
              >
                <span>
                  <strong>{feature.title}</strong>
                  <small>
                    {feature.id} · {off ? "꺼짐" : "켜짐"}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <ReferralStats />

      {data.ops ? (
        <section className="stack referral-stats">
          <h2>운영 집계</h2>
          <p className="muted">최근 7일 방문과 투표 실패 · 종류와 시각만</p>
          <div className="referral-table-wrap">
            <table className="referral-table ops-table">
              <thead>
                <tr>
                  <th scope="col">항목</th>
                  <th scope="col">내용</th>
                </tr>
              </thead>
              <tbody>
                {data.ops.visits.map((channel) => (
                  <tr key={channel.id}>
                    <th scope="row">방문 {channel.id}</th>
                    <td className="mono">
                      {channel.days.map((entry) => `${entry.day.slice(5)} ${entry.count}`).join(" · ")}
                    </td>
                  </tr>
                ))}
                {data.ops.voteFailures.kinds.map((row) => (
                  <tr key={row.kind}>
                    <th scope="row">실패 {row.kind}</th>
                    <td className="mono">{row.count}</td>
                  </tr>
                ))}
                {data.ops.voteFailures.recent.map((row, index) => (
                  <tr key={`${row.createdAt}-${index}`}>
                    <th scope="row">최근 {row.kind}</th>
                    <td className="mono">{formatKstMdDowTime(row.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="stack pending-queue">
        <h2>
          승인 대기{" "}
          <span className="mono">
            ({pendingProposals.length + pendingGuestbook.length})
          </span>
        </h2>
        {pendingProposals.length === 0 && pendingGuestbook.length === 0 ? (
          <p className="muted">대기 중인 항목이 없어요.</p>
        ) : null}
        {pendingProposals.map((proposal) => (
          <article key={proposal.id} className="proposal admin-card">
            <div className="proposal-main">
              <div className="proposal-top">
                <h3>{proposal.title}</h3>
                <span className="badge pending">제안 · 승인 대기</span>
              </div>
              <p className="meta">
                @{proposal.proposerName} · {formatKst(proposal.createdAt)} · 회차 {proposal.weekId}
              </p>
              {proposal.detail ? <p className="detail">{proposal.detail}</p> : null}
              <div className="admin-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/approve`)}>
                  승인
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/reject`)}>
                  거부
                </button>
              </div>
            </div>
          </article>
        ))}
        {pendingGuestbook.map((entry) => (
          <article key={entry.id} className="proposal admin-card">
            <div className="proposal-main">
              <div className="proposal-top">
                <h3>@{entry.nickname}</h3>
                <span className="badge pending">방명록 · 승인 대기</span>
              </div>
              <p>{entry.message}</p>
              <p className="meta">{formatKst(entry.createdAt)}</p>
              <div className="admin-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/guestbook/${entry.id}/approve`)}>
                  승인
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/guestbook/${entry.id}/reject`)}>
                  거부
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="stack">
        <div className="toolbar">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="제안 검색" />
          <select value={status} onChange={(event) => setStatus(event.target.value as ProposalStatus | "all")}>
            <option value="all">모든 상태</option>
            {Object.entries(STATUS_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {proposals.map((proposal) => (
          <article key={proposal.id} className="proposal admin-card">
            <div className="proposal-main">
              <div className="proposal-top">
                <h3>{proposal.title}</h3>
                <span className={`badge ${proposal.status}`}>{STATUS_LABEL[proposal.status]}</span>
              </div>
              <p className="meta">
                @{proposal.proposerName} · {formatKst(proposal.createdAt)} · 회차 {proposal.weekId} · <span className="mono">{proposal.voteCount}</span>표 · 신고 {proposal.reportCount}
              </p>
              {proposal.impossibleComment ? <p className="note">{proposal.impossibleComment}</p> : null}
              <div className="admin-actions">
                {pendingTieWeekIds.has(proposal.weekId) ? null : (
                  <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/winner`)}>
                    이번 회차 1등
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/ship`, { featureId: proposal.featureId ?? "" })}>
                  배포 완료
                </button>
                {proposal.status === "pending" ? null : (
                  <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/restore`)}>
                    투표 중으로
                  </button>
                )}
                {proposal.status === "pending" ? (
                  <>
                    <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/approve`)}>
                      승인
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/reject`)}>
                      거부
                    </button>
                  </>
                ) : null}
                <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/proposals/${proposal.id}/blind`)}>
                  가리기
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setTarget(target === proposal.id ? null : proposal.id)}>
                  구현 불가
                </button>
              </div>
              {target === proposal.id ? (
                <form
                  className="impossible-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(`/api/admin/proposals/${proposal.id}/impossible`, { reason, comment });
                  }}
                >
                  <select value={reason} onChange={(event) => setReason(event.target.value as ImpossibleReasonId)}>
                    {IMPOSSIBLE_REASONS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <input value={comment} onChange={(event) => setComment(event.target.value)} required minLength={2} maxLength={80} placeholder="한 줄 이유" />
                  <button className="btn btn-primary" type="submit">
                    내리기
                  </button>
                </form>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      <section className="stack">
        <h2>방명록</h2>
        {data.guestbook.map((entry) => (
          <article key={entry.id} className="proposal">
            <div className="proposal-main">
              <h3>
                @{entry.nickname}{" "}
                <span className={`badge ${entry.status === "published" && !entry.hidden ? "voting" : "pending"}`}>
                  {entry.hidden && entry.status === "published" ? "숨김" : GUESTBOOK_STATUS_LABEL[entry.status]}
                </span>
              </h3>
              <p>{entry.message}</p>
              <div className="admin-actions">
                {entry.status === "pending" ? (
                  <>
                    <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/guestbook/${entry.id}/approve`)}>
                      승인
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/guestbook/${entry.id}/reject`)}>
                      거부
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={() => void run(`/api/admin/guestbook/${entry.id}`, { hidden: !entry.hidden })}>
                    {entry.hidden ? "다시 보이기" : "숨기기"}
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </section>

      <section>
        <h2>최근 처리</h2>
        <ul className="audit">
          {data.audit.map((row) => (
            <li key={row.id}>
              <span className="mono">{row.action}</span> {row.detail}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
