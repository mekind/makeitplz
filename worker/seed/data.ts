import type { FeatureCategory } from "../../shared/types";

export const WEEK0 = {
  id: "week-0",
  label: "Week 0 · 시드",
  startsAt: "2026-12-06T15:00:00.000Z",
  voteDeadlineAt: "2026-12-11T14:59:59.000Z",
  shipsAt: "2026-12-13T12:00:00.000Z",
} as const;

export interface SeedFeature {
  id: string;
  featureId: string;
  title: string;
  detail: string;
  proposerName: string;
  voteCount: number;
  category: FeatureCategory;
  createdAt: string;
}

export const WEEK0_FEATURES: SeedFeature[] = [
  {
    id: "seed-pomodoro",
    featureId: "w00-pomodoro",
    title: "포모도로 타이머",
    detail: "25분 집중, 5분 휴식. 탭을 벗어나면 딴짓으로 기록해요.",
    proposerName: "집중하는사람",
    voteCount: 48,
    category: "util",
    createdAt: "2026-12-07T01:00:00.000Z",
  },
  {
    id: "seed-pixel-pet",
    featureId: "w00-pixel-pet",
    title: "픽셀 펫 스위치",
    detail: "실험실 스위치를 켜면 화면 아래에서 주황 블록 펫이 돌아다녀요.",
    proposerName: "픽셀정원사",
    voteCount: 36,
    category: "toy",
    createdAt: "2026-12-07T02:00:00.000Z",
  },
  {
    id: "seed-guestbook",
    featureId: "w00-guestbook",
    title: "한 줄 방명록",
    detail: "한 줄만 적는 방명록. 링크는 빼고, 최근 50줄만 남아요.",
    proposerName: "첫손님",
    voteCount: 29,
    category: "community",
    createdAt: "2026-12-07T03:00:00.000Z",
  },
];

export interface SeedCandidate {
  id: string;
  title: string;
  detail: string;
  proposerName: string;
  category: FeatureCategory;
}

export const LAUNCH_CANDIDATES: SeedCandidate[] = [
  {
    id: "seed-candidate-terminal",
    title: "바쁜 척 가짜 터미널",
    detail: "아무것도 안 해도 컴파일 중인 것처럼 보이게.",
    proposerName: "터미널장인",
    category: "toy",
  },
  {
    id: "seed-candidate-lunch",
    title: "점심 메뉴 룰렛",
    detail: "오늘 점심, 돌리기만 하면 결정.",
    proposerName: "점심고민",
    category: "util",
  },
  {
    id: "seed-candidate-converter",
    title: "광고 없는 JSON·JWT·타임스탬프 변환기",
    detail: "붙여 넣고 바로 읽는 개발자 도구.",
    proposerName: "도구러",
    category: "util",
  },
  {
    id: "seed-candidate-salary",
    title: "실시간 월급 루팡 카운터",
    detail: "근무 시간에 쌓이는 금액을 보여 줘요.",
    proposerName: "월급루팡",
    category: "toy",
  },
  {
    id: "seed-candidate-click",
    title: "10초 광클 챌린지",
    detail: "10초 동안 얼마나 누르나.",
    proposerName: "광클왕",
    category: "toy",
  },
  {
    id: "seed-candidate-bubble",
    title: "무한 뽁뽁이",
    detail: "터지는 만족감만 남기고 광고는 빼기.",
    proposerName: "뽁뽁이",
    category: "toy",
  },
  {
    id: "seed-candidate-fortune",
    title: "오늘의 개발자 포춘쿠키",
    detail: "하루 한 줄, 빌드 전에 뽑기.",
    proposerName: "포춘개발",
    category: "community",
  },
  {
    id: "seed-candidate-balance",
    title: "1초 밸런스 게임",
    detail: "1초 안에 고르는 양자택일.",
    proposerName: "밸런서",
    category: "community",
  },
  {
    id: "seed-candidate-win98",
    title: "윈도우 98 레트로 테마 스위치",
    detail: "실험실 스위치에 올리는 레트로 스킨.",
    proposerName: "레트로",
    category: "theme",
  },
  {
    id: "seed-candidate-lofi",
    title: "비 오는 날 Lo-fi 백색소음",
    detail: "창가 비 소리로 일요일 전 집중.",
    proposerName: "비오는날",
    category: "theme",
  },
];
