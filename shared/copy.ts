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

/** 광장 히어로 첫 줄. */
export const PLAZA_HEADLINE_LINE1 = "아이디어를 모아 사이트를 완성해요";

/** 광장 히어로 강조 둘째 줄 · 짧은 슬로건. */
export const PLAZA_HEADLINE_LINE2 = "일은 내 봇들이 해줍니다";

export const PLAZA_LEDE =
  "원하는 기능을 제안하고 투표해 주세요. 1등 기능을 AI 봇 팀이 만들어 일요일 밤 9시에 이 사이트에 추가해요.";

/** 문서 title / OG·Twitter title. */
export const SITE_DOCUMENT_TITLE = `MakeItPlz 만들어주세요 — ${PLAZA_HEADLINE_LINE2}`;

/** meta description · OG·Twitter description. */
export const SITE_META_DESCRIPTION = PLAZA_LEDE;

/** CONTACT_EMAIL 로 바꾸고 싶을 때 예: kind: "email", href: "mailto:you@example.com", label: "you@example.com" */
export type ContactConfig = typeof CONTACT;

export const OPERATOR_LABEL = "운영자";

/** 광장·공유 페이지에서 운영자 예시 후보에 쓰는 짧은 라벨. */
export const OPERATOR_EXAMPLE_LABEL = "예시 후보";

/** 시드·런칭 후보 id 접두사. 방문자가 닉네임에 '운영자'를 넣어도 해당되지 않습니다. */
export function isOperatorProposalId(id: string): boolean {
  return id.startsWith("seed-");
}

/**
 * id 또는 sourceProposalId 체인에 시드 조상이 있으면 운영자 예시.
 * lookup은 누락 시 undefined를 돌려야 합니다 (체인 끝).
 */
export function isOperatorOrigin(
  row: { id: string; sourceProposalId?: string | null },
  lookup: (id: string) => { id: string; sourceProposalId?: string | null } | undefined = () => undefined,
): boolean {
  let current: { id: string; sourceProposalId?: string | null } | undefined = row;
  const seen = new Set<string>();
  while (current) {
    if (isOperatorProposalId(current.id)) return true;
    const parentId = current.sourceProposalId;
    if (!parentId || seen.has(current.id)) return false;
    seen.add(current.id);
    current = lookup(parentId);
  }
  return false;
}

export function shareDescription(proposerName: string, operatorMade: boolean): string {
  if (operatorMade) return `운영자가 올린 예시 후보예요. ${PLAZA_HEADLINE_LINE2}`;
  return `${proposerName} 님이 만들어달라고 했어요. ${PLAZA_HEADLINE_LINE2}`;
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
  summary: "4주 시험 운영(1/4~1/31) · 큰 기능은 축소 구현 · 쉬는 주는 월 1회까지",
  bullets: [
    "4주 시험 운영 기간은 2027-01-04(월)~01-31(일)입니다.",
    "축소 구현: 1등 기능을 주말 4~6시간 안에 그대로 만들기 어려우면 범위를 줄여 구현합니다.",
    "차순위: 축소해도 구현할 수 없으면 사유를 공개하고 다음 순위 기능을 구현합니다.",
    "스킵 주: 쉬는 주는 월 1회까지 미리 공지합니다. 미완료 기능은 다음 주에 우선 처리하고, 당일 지연되면 X/Threads에 알립니다.",
    "동점·0표: 최다 득표가 동점이면 운영자가 동점 후보 중에서 고르고, 모두 0표면 그 주는 1등을 정하지 않습니다.",
    "4주가 끝나면 기존 기능과 데이터는 유지한 채 계속 운영, 격주 운영, 종료 중 하나를 정합니다.",
  ],
} as const;

export const FOOTER_PRIVACY = {
  storage:
    "계정은 없고, 도배 방지용으로 IP를 해시해 짧게 보관합니다. 어느 채널로 들어왔는지는 날짜별 합계만 남겨요. 제안·방명록·투표 쿠키가 남을 수 있어요.",
  deletion: "삭제·정정 요청은",
} as const;
