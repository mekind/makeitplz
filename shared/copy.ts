/**
 * 사이트에 보이는 고정 문구.
 * 런칭·운영 중 문구만 바꿀 때는 이 파일을 고치면 됩니다.
 */

/** 공개 저장소. VITE_SOURCE_URL 이 있으면 프론트에서 그걸 우선합니다. */
export const DEFAULT_SOURCE_URL = "https://github.com/mekind/makeitplz";

/** 삭제 요청·문의 창구. GitHub Issues 링크를 바꿨거나 이메일로 바꾸려면 여기를 수정하세요. */
export const CONTACT = {
  kind: "github-issues" as const,
  href: "https://github.com/mekind/makeitplz/issues",
  label: "GitHub Issues",
} as const;

export const PLAZA_LEDE =
  "원하는 기능을 제안하고 투표해 주세요. 1등 기능을 일요일 밤 9시에 만들어 이 사이트에 추가합니다.";

/** CONTACT_EMAIL 로 바꾸고 싶을 때 예: kind: "email", href: "mailto:you@example.com", label: "you@example.com" */
export type ContactConfig = typeof CONTACT;

export const OPERATOR_LABEL = "운영자";

/** 시드·런칭 후보 id 접두사. UI 배지와 표시용. */
export function isOperatorProposalId(id: string): boolean {
  return id.startsWith("seed-");
}

/**
 * 광장에 앞세워 보여줄 운영자 런칭 후보 3개.
 * 장난감·바로 쓸 유틸·가벼운 커뮤니티를 하나씩 골랐습니다.
 * 나머지 7개는 접힌 "더 보기"에 둡니다.
 */
export const FEATURED_LAUNCH_CANDIDATE_IDS = [
  "seed-candidate-terminal",
  "seed-candidate-lunch",
  "seed-candidate-converter",
] as const;

export function isFeaturedLaunchCandidate(id: string): boolean {
  return (FEATURED_LAUNCH_CANDIDATE_IDS as readonly string[]).includes(id);
}

/** 제안 폼 옆 운영 규칙. 짧게 유지하고, 모바일에서는 RulesBanner가 접습니다. */
export const PLAZA_RULES = {
  title: "이번 시즌 운영 안내",
  summary: "4주 시험 운영 · 투표는 참고 신호 · 구현이 안 되면 축소·차순위·휴재",
  bullets: [
    "1등 제안을 그대로 만들기 어려우면 축소판을 올리거나, 차순위를 만들거나, 그 주는 쉽니다. 이유는 공개해요.",
    "투표는 가볍게 열려 있어서 조작될 수 있어요. 참고 신호이지, 반드시 그대로 만들겠다는 약속은 아니에요.",
    "지금은 4주 시험 운영이에요. 데이터를 지우지 않은 채, 4주 뒤에 계속·격주·종료를 정합니다.",
  ],
} as const;

export const FOOTER_PRIVACY = {
  storage:
    "계정은 없고, 도배 방지용으로 IP를 해시해 짧게 보관합니다. 유입 채널(?ref=)은 일자별 합계만 남깁니다. 제안·방명록·투표 쿠키가 남을 수 있어요.",
  deletion: "삭제·정정 요청은",
} as const;
