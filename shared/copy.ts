/**
 * 사이트에 보이는 고정 문구.
 * 런칭·운영 중 문구만 바꿀 때는 이 파일을 고치면 됩니다.
 */

import {
  closeWeekdayKo,
  formatCloseClock,
  kstParts,
  openWeekdayKo,
  SCHEDULE,
  trialCloseIso,
  trialShipIso,
  weekTimesFromMondayId,
} from "./week";

/** 의견·문의 창구. 메일 주소를 바꾸려면 여기를 수정하세요. */
export const CONTACT = {
  kind: "email" as const,
  href: "mailto:makeitplzsite@gmail.com",
  label: "의견·문의",
  guestbook: {
    label: "방명록",
    href: "/gallery/w00-guestbook",
  },
  xDm: {
    label: "X @makeitplzsite",
    href: "https://x.com/makeitplzsite",
  },
  threadsDm: {
    label: "Threads @makeitplzsite",
    href: "https://www.threads.net/@makeitplzsite",
  },
  /** 삭제·정정 요청용. 링크는 href와 동일합니다. */
  deletionLead: "삭제 요청:",
  deletionLabel: "makeitplzsite@gmail.com",
} as const;

/** 방명록 입력 안내. requireApproval 에 따라 공개 안내를 붙입니다. */
export const GUESTBOOK_HINT = {
  off: "사이트 의견이나 불편한 점도 한 줄로 남겨 주세요.",
  on: "사이트 의견이나 불편한 점도 남겨 주세요. 확인 후 공개돼요.",
} as const;

export const PLAZA_LEDE =
  "기능을 제안하고 투표해 주세요. 표를 가장 많이 받은 기능은 AI 봇이 만들어 다음 주에 추가합니다.";

/** 투표가 열린 1회차 광장 상태줄. */
export const ROUND1_OPEN_STATUS =
  "진행 중 실험 · 이번 주 1등 기능은 AI 봇이 만들어 다음 주에 추가해요";

/** 후보가 없을 때 광장 빈 상태. */
export const PLAZA_EMPTY_COPY = "아직 제안이 없어요. 첫 제안을 남겨 주세요.";

/** 빈 광장에서 미리 만든 기능 카드 배지. */
export const PLAZA_PREVIEW_BADGE = "운영자가 미리 만든 기능";

/** 제안 입력칸 placeholder. */
export const PROPOSAL_TITLE_PLACEHOLDER = "예: 새로고침하면 칭찬해 주는 버튼";

/** 광장 제안 섹션 제목과, 승인 후 공개 안내. */
export const PROPOSAL_SECTION_COPY = {
  title: "다음에 붙일 기능, 한 줄로 제안해 주세요",
  approvalOn: "운영자 확인 후 광장에 공개돼요.",
} as const;

/** 1회차 주제 아래 안내. 회차마다 themes.ts 의 nextNote 로 갈아끼웁니다. */
export const ROUND_1_THEME_NEXT_NOTE =
  "회차가 갈수록 더 큰 기능을 받아요. 2회차 주제는 1/9에 공개해요.";

/** 사이트·공유 카드 기본 설명. */
export const SITE_DESCRIPTION =
  "다음에 붙일 기능을 제안하고 투표해 주세요. 1등은 AI 봇이 만들어 다음 주에 추가합니다.";

/** 히어로·푸터에 쓰는 헤드라인. */
export const SITE_HEADLINE = "이 사이트, 다음엔 뭘 붙일까요?";

export const SITE_TITLE = `MakeItPlz 만들어주세요 | ${SITE_HEADLINE}`;

/** 정적·동적 OG 기본 이미지. 공유 페이지·index.html 이 경로를 씁니다. */
export const DEFAULT_OG_IMAGE_PATH = "/og/og-light-v2.png";

/** HTML 셸(Pages function)용 경로별 메타. 크롤러는 SPA title 갱신 전에 이걸 봅니다. */
export const PAGE_META = {
  home: {
    path: "/",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  gallery: {
    path: "/gallery",
    title: "박물관 | MakeItPlz 만들어주세요",
    description: "매주 투표로 정해 실제로 붙인 기능들을 박물관에서 바로 써 보세요.",
  },
  hall: {
    path: "/hall",
    title: "명예의 전당 | MakeItPlz 만들어주세요",
    description: "목요일 공개를 목표로 실제로 올라간 기능과 시즌 기록을 모았습니다.",
  },
  admin: {
    path: "/admin",
    title: "관리 | MakeItPlz 만들어주세요",
    description: SITE_DESCRIPTION,
  },
} as const;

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
  if (operatorMade) return "운영자가 올린 예시 후보예요. 1등은 AI 봇이 만들어 다음 주에 추가해요.";
  return `${proposerName} 님이 만들어달라고 했어요. 1등은 AI 봇이 만들어 다음 주에 추가해요.`;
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

function mdKo(iso: string): string {
  const parts = kstParts(new Date(iso));
  return `${parts.month}/${parts.day}`;
}

function ymdKo(iso: string): string {
  const parts = kstParts(new Date(iso));
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][
    new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()
  ];
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}(${weekday})`;
}

const FOURTH_CLOSE = trialCloseIso(SCHEDULE.trialRounds);
const FIRST_SHIP = trialShipIso(1);
const FOURTH_SHIP = trialShipIso(SCHEDULE.trialRounds);
const FIRST_WINDOW = weekTimesFromMondayId(SCHEDULE.launchDate).label;
const TRIAL_START = SCHEDULE.launchPlazaAt;

/** 광장 히어로 근처 운영 규칙. 요약은 항상 보이고, 상세는 RulesBanner에서 펼칩니다. */
export const PLAZA_RULES = {
  title: "이번 시즌 운영 안내",
  summary: `투표 4회 시험 운영(${mdKo(TRIAL_START)}~${mdKo(FOURTH_CLOSE)}) · 목요일 배포 목표 · 큰 기능은 축소 구현`,
  bullets: [
    `시험 운영: ${ymdKo(TRIAL_START)}~${ymdKo(FOURTH_CLOSE)}에 투표를 4회 진행합니다. 첫 회차는 ${FIRST_WINDOW.replace("–", "~")}의 7일이고, 첫 배포는 ${mdKo(FIRST_SHIP)}(목), 마지막 배포는 ${mdKo(FOURTH_SHIP)}(목)이 목표입니다.`,
    `일정: 투표는 ${openWeekdayKo()}요일부터 ${closeWeekdayKo()}요일까지 7일 동안 열려 있고 매주 ${closeWeekdayKo()}요일 ${formatCloseClock()} KST에 마감하며, 마감과 동시에 다음 회차가 시작됩니다. 1등 기능은 다음 주 목요일 21:00 KST 배포가 목표이며, 늦어도 그 주 ${closeWeekdayKo()}요일 ${formatCloseClock()} KST 마감 전까지 배포합니다.`,
    "축소 구현: 1등 기능을 한 주에 쓸 수 있는 4~6시간 안에 그대로 만들기 어려우면 범위를 줄여 구현합니다.",
    "차순위: 축소해도 구현할 수 없으면 사유를 공개하고 다음 순위 기능을 구현합니다.",
    `스킵 회차: 쉬는 회차는 월 1회까지 미리 공지합니다. 목요일 목표보다 늦어지면 X/Threads에 알리고, 그 주 ${closeWeekdayKo()}요일 ${formatCloseClock()} KST 마감까지 끝내지 못한 기능은 다음 회차에 우선 처리합니다.`,
    "동점·0표: 1등과 2등의 표 차이가 2표 이내면 동점처럼 운영자가 고르고 그 이유를 공개합니다. 모두 0표면 그 회차는 1등을 정하지 않습니다.",
    "시험 운영이 끝나면 기존 기능과 데이터는 유지한 채 계속 운영, 격주 운영, 종료 중 하나를 정합니다.",
  ],
} as const;

/** Proposal form helper / after-submit copy. Driven by settings.requireApproval. */
export const PROPOSAL_APPROVAL_COPY = {
  on: "확인 후 광장에 공개돼요",
  off: "바로 광장에 올라가요",
} as const;

export const RESULTS_X = {
  handle: "@makeitplzsite",
  href: "https://x.com/makeitplzsite",
  /** Prefix before the linked handle. */
  lead: "결과는 X ",
  /** Suffix after the linked handle. */
  trail: "에서 알려 드려요",
} as const;

export const FOOTER_PRIVACY = {
  storage:
    "계정은 없고, 도배 방지용으로 IP를 해시해 짧게 보관합니다. 어느 채널로 들어왔는지는 날짜별 합계만 남겨요. 제안·방명록·투표 쿠키가 남을 수 있어요.",
  /** Keep the cookie list from breaking after a middle dot. Visible copy stays the same. */
  storageLead:
    "계정은 없고, 도배 방지용으로 IP를 해시해 짧게 보관합니다. 어느 채널로 들어왔는지는 날짜별 합계만 남겨요.",
  cookieList: "제안·방명록·투표 쿠키",
  storageTrail: "가 남을 수 있어요.",
  deletion: "삭제·정정 요청은",
} as const;
