export const IMPOSSIBLE_REASONS = [
  { id: "time", label: "⏱️ 축소해도 규모 초과" },
  { id: "paid", label: "💸 유료 API/인프라" },
  { id: "tech", label: "🔧 기술 제약" },
  { id: "policy", label: "🚫 중복/정책" },
] as const;

export type ImpossibleReasonId = (typeof IMPOSSIBLE_REASONS)[number]["id"];

export type ProposalStatus = "pending" | "voting" | "winner" | "shipped" | "impossible" | "blinded";

export type FeatureCategory = "util" | "toy" | "community" | "theme";

export const CATEGORY_LABEL: Record<FeatureCategory, string> = {
  util: "유틸",
  toy: "장난감",
  community: "커뮤니티",
  theme: "테마",
};

export const STATUS_LABEL: Record<ProposalStatus, string> = {
  pending: "승인 대기",
  voting: "투표 중",
  winner: "이번 회차 1등",
  shipped: "배포 완료",
  impossible: "구현 불가",
  blinded: "가림",
};

export interface WeekView {
  id: string;
  label: string;
  startsAt: string;
  voteDeadlineAt: string;
  /** 다음 주 목요일 21:00 KST 공개 목표. 주차 id에서 계산합니다. */
  shipsAt: string;
  /** 다음 금요일 23:59:59 KST 공개 마감. 다음 투표 마감과 같습니다. */
  shipDeadlineAt: string;
  /** 광장 회차 전환. 런칭 전은 일요일 21:00, 이후는 금요일 23:59 마감과 같습니다. */
  switchesAt: string;
  phase: "voting" | "building";
  dDay: number;
  voteOpen: boolean;
}

export interface ProposalView {
  id: string;
  weekId: string;
  title: string;
  detail: string;
  proposerName: string;
  status: ProposalStatus;
  impossibleReason: ImpossibleReasonId | null;
  impossibleComment: string | null;
  voteCount: number;
  carryCount: number;
  carryRank: number | null;
  category: FeatureCategory | null;
  featureId: string | null;
  shippedAt: string | null;
  createdAt: string;
  /** 시드 id 또는 그 이월 후손. proposerName과 무관. */
  operatorMade: boolean;
}

export interface ProposalAdmin extends ProposalView {
  reportCount: number;
}

export type GuestbookStatus = "pending" | "published" | "rejected";

export interface GuestbookEntry {
  id: string;
  nickname: string;
  message: string;
  createdAt: string;
  hidden?: boolean;
  status?: GuestbookStatus;
}

export interface PublicSettings {
  writesFrozen: boolean;
  /** 새 제안·방명록을 승인 후에만 공개. 기본 OFF. */
  requireApproval: boolean;
}

export interface PendingTie {
  weekId: string;
  weekLabel: string;
  topVotes: number;
  candidates: ProposalAdmin[];
}

/**
 * 광장 빌드 바 상태. 공개 읽기만으로 계산하며 rollover를 돌리지 않습니다.
 * - voting: 투표 중
 * - pending_leader: 마감 후 단독 최다이나 아직 winner 미반영
 * - winner: status=winner
 * - shipped: 이번 회차 1등이 이미 배포됨
 * - tie: 동점 대기
 * - no_winner: 전원 0표 등으로 1등 없음
 */
export type PlazaBuildPhase = "voting" | "pending_leader" | "winner" | "shipped" | "tie" | "no_winner";

export interface ExcludedWinnerView {
  id: string;
  title: string;
  reason: ImpossibleReasonId | null;
  reasonLabel: string | null;
  comment: string | null;
}

/**
 * 지난주(또는 지연된) 1등 제작 상태. 공개 읽기만으로 계산하며 pending/blinded 는 넣지 않습니다.
 */
export interface PreviousBuildView {
  weekId: string;
  weekLabel: string;
  phase: PlazaBuildPhase;
  title: string | null;
  proposalId: string | null;
  featureId: string | null;
  shipsAt: string;
  shipDeadlineAt: string;
  delayed: boolean;
  excludedWinner: ExcludedWinnerView | null;
  /** building: 차순위 제작 중. choosing: 운영자가 다음 순위를 고르는 중. */
  fallback: "building" | "choosing" | null;
  /** Operator public reason when resolving a close/tie pick. */
  pickReason: string | null;
}

export interface HomeResponse {
  week: WeekView;
  submission: { weekId: string; label: string; queued: boolean };
  proposals: ProposalView[];
  excluded: ProposalView[];
  settings: PublicSettings;
  /** 투표 마감 후 최다 득표 동점이라 운영자 선택을 기다리는 중. */
  pendingTie: boolean;
  buildPhase: PlazaBuildPhase;
  /** 첫 번째 공개 제작 카드. previousBuilds[0] 과 같습니다. */
  previousBuild: PreviousBuildView | null;
  /** 지연 건을 앞에 둔 공개 제작 카드 목록. */
  previousBuilds: PreviousBuildView[];
  turnstileSiteKey: string | null;
}

export interface AdminBuildCandidate {
  id: string;
  title: string;
  status: ProposalStatus;
  voteCount: number;
  proposerName: string;
}

export interface AdminBuildItem {
  weekId: string;
  weekLabel: string;
  phase: PlazaBuildPhase;
  title: string | null;
  proposalId: string | null;
  shipsAt: string;
  shipDeadlineAt: string;
  overdue: boolean;
  delayed: boolean;
  fallback: PreviousBuildView["fallback"];
  excludedWinner: ExcludedWinnerView | null;
  candidates: AdminBuildCandidate[];
}

export interface HallEntry {
  proposalId: string;
  weekId: string;
  weekLabel: string;
  title: string;
  detail: string;
  proposerName: string;
  voteCount: number;
  shippedAt: string;
  featureId: string | null;
  category: FeatureCategory | null;
  /** 시드·런칭 후보 등 운영자가 넣은 기록. */
  operatorMade: boolean;
  /** Operator public reason when this round was a close/tie pick. */
  pickReason: string | null;
}

export function isImpossibleReason(value: unknown): value is ImpossibleReasonId {
  return typeof value === "string" && IMPOSSIBLE_REASONS.some((reason) => reason.id === value);
}

export function reasonLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  return IMPOSSIBLE_REASONS.find((reason) => reason.id === id)?.label ?? null;
}
