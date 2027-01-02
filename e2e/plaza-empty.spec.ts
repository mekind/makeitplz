import { expect, test, type Page } from "@playwright/test";

const PLACEHOLDER = "예: 새로고침하면 칭찬해 주는 버튼";
const EMPTY_COPY = "아직 제안이 없어요. 첫 제안을 남겨 주세요.";
const PREVIEW_BADGE = "운영자가 미리 만든 기능";
const ROUND1_STATUS = "진행 중 실험 · 이번 주 1등 기능은 AI 봇이 만들어 다음 주에 추가해요";
const PREVIEW_FEATURES = [
  { id: "w00-pomodoro", title: "포모도로 타이머" },
  { id: "w00-pixel-pet", title: "픽셀 펫 스위치" },
  { id: "w00-guestbook", title: "한 줄 방명록" },
] as const;

const WEEK = {
  id: "2027-01-04",
  label: "1/2–1/8",
  startsAt: "2027-01-01T15:00:00.000Z",
  voteDeadlineAt: "2027-01-08T14:59:59.000Z",
  shipsAt: "2027-01-07T12:00:00.000Z",
  shipDeadlineAt: "2027-01-08T14:59:59.000Z",
  switchesAt: "2027-01-08T14:59:59.000Z",
  phase: "voting",
  dDay: 6,
  voteOpen: true,
};

const SEED_TITLES = [
  ["seed-candidate-terminal", "바쁜 척 가짜 터미널"],
  ["seed-candidate-lunch", "점심 메뉴 룰렛"],
  ["seed-candidate-converter", "광고 없는 JSON·JWT·타임스탬프 변환기"],
  ["seed-candidate-salary", "실시간 월급 루팡 카운터"],
  ["seed-candidate-click", "10초 광클 챌린지"],
  ["seed-candidate-bubble", "무한 뽁뽁이"],
  ["seed-candidate-fortune", "오늘의 개발자 포춘쿠키"],
  ["seed-candidate-balance", "1초 밸런스 게임"],
  ["seed-candidate-win98", "윈도우 98 레트로 테마 스위치"],
  ["seed-candidate-lofi", "비 오는 날 Lo-fi 백색소음"],
] as const;

function proposal(id: string, title: string, voteCount: number, index: number) {
  return {
    id,
    weekId: WEEK.id,
    title,
    detail: "",
    proposerName: "운영자",
    status: "voting",
    impossibleReason: null,
    impossibleComment: null,
    voteCount,
    carryCount: 0,
    carryRank: null,
    category: null,
    featureId: null,
    shippedAt: null,
    createdAt: `2027-01-02T03:${String(index).padStart(2, "0")}:00.000Z`,
    operatorMade: true,
  };
}

function homeBody(proposals: ReturnType<typeof proposal>[]) {
  return {
    week: WEEK,
    submission: { weekId: WEEK.id, label: WEEK.label, queued: false },
    proposals,
    excluded: [],
    settings: { writesFrozen: false, requireApproval: false },
    pendingTie: false,
    buildPhase: "voting",
    previousBuild: null,
    previousBuilds: [],
    turnstileSiteKey: null,
  };
}

async function mockHome(page: Page, proposals: ReturnType<typeof proposal>[]): Promise<void> {
  await page.route("**/api/home", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(homeBody(proposals)),
    });
  });
  await page.route("**/api/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ votes: [] }),
    });
  });
}

async function proposalPlaceholder(page: Page): Promise<string> {
  const desktop = page.locator(".plaza-side-desktop input[placeholder]");
  if (await desktop.isVisible()) return (await desktop.getAttribute("placeholder")) ?? "";
  await page.locator(".propose-cta-btn").click();
  return (await page.locator(".propose-mobile input[placeholder]").first().getAttribute("placeholder")) ?? "";
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const) {
  test(`${viewport.width}x${viewport.height} empty plaza shows preview features without vote controls`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockHome(page, []);
    await page.goto("/");
    await expect(page.getByText(EMPTY_COPY)).toBeVisible();
    await expect(page.locator(".plaza-empty .feature-card")).toHaveCount(3);
    for (const feature of PREVIEW_FEATURES) {
      const card = page.locator(".plaza-empty .feature-card", { hasText: feature.title });
      await expect(card).toBeVisible();
      await expect(card.getByText(PREVIEW_BADGE)).toBeVisible();
    }
    await expect(page.locator(".ui-btn--vote")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "인기순" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "최신순" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "전체" })).toHaveCount(0);
    await expect(page.getByText("제외된 제안 보기 (0)")).toHaveCount(0);
    expect(await proposalPlaceholder(page)).toBe(PLACEHOLDER);
    await assertNoHorizontalOverflow(page);

    await page.locator(".plaza-empty .feature-card", { hasText: "포모도로 타이머" }).click();
    await page.waitForURL("**/gallery/w00-pomodoro");
    await expect(page.getByRole("heading", { name: "포모도로 타이머" })).toBeVisible();
  });

  test(`${viewport.width}x${viewport.height} ten candidates stay expanded after votes`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const proposals = SEED_TITLES.map(([id, title], index) => proposal(id, title, index < 3 ? index + 1 : 0, index));
    await mockHome(page, proposals);
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: ROUND1_STATUS })).toBeVisible();
    for (const [, title] of SEED_TITLES) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.locator("#candidates .ui-row")).toHaveCount(10);
    expect(await proposalPlaceholder(page)).toBe(PLACEHOLDER);
    await assertNoHorizontalOverflow(page);
  });

  test(`${viewport.width}x${viewport.height} first votes keep all ten seeds open without more`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const proposals = SEED_TITLES.map(([id, title], index) =>
      proposal(id, title, index === 0 ? 2 : index === 1 ? 1 : 0, index),
    );
    await mockHome(page, proposals);
    await page.goto("/");
    for (const [, title] of SEED_TITLES) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.locator("#candidates .ui-row")).toHaveCount(10);
    await expect(page.getByText("더 보기")).toHaveCount(0);
    await expect(page.getByText(/운영자 예시 \d+개 더 보기/)).toHaveCount(0);
  });
}
