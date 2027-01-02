import { expect, test, type Page } from "@playwright/test";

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

const SEEDS = [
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

type VoteState = {
  counts: Record<string, number>;
  voted: Set<string>;
  failVote: boolean;
};

function proposals(state: VoteState) {
  return SEEDS.map(([id, title], index) => ({
    id,
    weekId: WEEK.id,
    title,
    detail: "",
    proposerName: "운영자",
    status: "voting",
    impossibleReason: null,
    impossibleComment: null,
    voteCount: state.counts[id] ?? 0,
    carryCount: 0,
    carryRank: null,
    category: null,
    featureId: null,
    shippedAt: null,
    createdAt: `2026-12-21T00:${String(10 + index).padStart(2, "0")}:00.000Z`,
    operatorMade: true,
  }));
}

async function mockPlaza(page: Page, state: VoteState): Promise<void> {
  await page.addInitScript(() => {
    window.turnstile = {
      render: (_element, options) => {
        const callback = options.callback;
        if (typeof callback === "function") callback("vote-token");
        return "widget-1";
      },
      remove: () => undefined,
    };
  });
  await page.route("**/api/home", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        week: WEEK,
        submission: { weekId: WEEK.id, label: WEEK.label, queued: false },
        proposals: proposals(state),
        excluded: [],
        settings: { writesFrozen: false, requireApproval: false },
        pendingTie: false,
        buildPhase: "voting",
        previousBuild: null,
        previousBuilds: [],
        turnstileSiteKey: "test-site-key",
      }),
    });
  });
  await page.route("**/api/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ votes: [...state.voted] }),
    });
  });
  await page.route("**/api/proposals/*/vote", async (route) => {
    if (state.failVote) {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "투표하지 못했어요." }),
      });
      return;
    }
    const id = new URL(route.request().url()).pathname.split("/")[3] ?? "";
    const had = state.voted.has(id);
    if (had) {
      state.voted.delete(id);
      state.counts[id] = Math.max(0, (state.counts[id] ?? 0) - 1);
    } else {
      state.voted.add(id);
      state.counts[id] = (state.counts[id] ?? 0) + 1;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ voted: !had, voteCount: state.counts[id] ?? 0 }),
    });
  });
}

function row(page: Page, title: string) {
  return page.locator("#candidates .ui-row", { hasText: title });
}

test("first vote updates count, lead badge, order, and clears the zero banner", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state: VoteState = { counts: {}, voted: new Set(), failVote: false };
  await mockPlaza(page, state);
  await page.goto("/");
  await expect(page.getByText("아직 모두 0표예요. 첫 표를 골라 주세요!")).toBeVisible();
  await row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: /이거요/ }).click();

  const salary = row(page, "실시간 월급 루팡 카운터");
  await expect(salary.getByRole("button", { name: "투표함, 1표" })).toBeVisible();
  await expect(salary.getByText("현재 1위")).toBeVisible();
  await expect(page.locator("#candidates .ui-row").first().getByRole("heading", { name: "실시간 월급 루팡 카운터" })).toBeVisible();
  await expect(page.locator("#candidates .ui-row").first().locator(".ui-rank")).toHaveText("01");
  await expect(page.getByText("아직 모두 0표예요. 첫 표를 골라 주세요!")).toHaveCount(0);
  await expect(page.locator("#candidates .ui-row")).toHaveCount(10);
  await expect(page.getByText(/운영자 예시 \d+개 더 보기/)).toHaveCount(0);
});

test("a later vote updates a tie immediately", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state: VoteState = {
    counts: { "seed-candidate-salary": 1 },
    voted: new Set(),
    failVote: false,
  };
  await mockPlaza(page, state);
  await page.goto("/");
  await expect(row(page, "실시간 월급 루팡 카운터").getByText("현재 1위")).toBeVisible();

  await row(page, "점심 메뉴 룰렛").getByRole("button", { name: /이거요/ }).click();
  await expect(row(page, "점심 메뉴 룰렛").getByRole("button", { name: "투표함, 1표" })).toBeVisible();
  await expect(row(page, "점심 메뉴 룰렛").getByText("공동 1위")).toBeVisible();
  await expect(row(page, "실시간 월급 루팡 카운터").getByText("공동 1위")).toBeVisible();
  await expect(page.locator("#candidates .ui-row").nth(0).getByRole("heading", { name: "점심 메뉴 룰렛" })).toBeVisible();
  await expect(page.locator("#candidates .ui-row").nth(1).getByRole("heading", { name: "실시간 월급 루팡 카운터" })).toBeVisible();
});

test("a later vote updates an overtake immediately", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state: VoteState = {
    counts: { "seed-candidate-salary": 1, "seed-candidate-lunch": 1 },
    voted: new Set(),
    failVote: false,
  };
  await mockPlaza(page, state);
  await page.goto("/");
  await expect(row(page, "점심 메뉴 룰렛").getByText("공동 1위")).toBeVisible();

  await row(page, "점심 메뉴 룰렛").getByRole("button", { name: /이거요/ }).click();
  await expect(row(page, "점심 메뉴 룰렛").getByRole("button", { name: "투표함, 2표" })).toBeVisible();
  await expect(row(page, "점심 메뉴 룰렛").getByText("현재 1위")).toBeVisible();
  await expect(row(page, "실시간 월급 루팡 카운터").getByText("공동 1위")).toHaveCount(0);
  await expect(page.locator("#candidates .ui-row").first().getByRole("heading", { name: "점심 메뉴 룰렛" })).toBeVisible();
});

test("cancel restores the all-zero plaza", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state: VoteState = { counts: {}, voted: new Set(), failVote: false };
  await mockPlaza(page, state);
  await page.goto("/");
  await row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: /이거요/ }).click();
  await expect(row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: "투표함, 1표" })).toBeVisible();

  await row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: /투표함/ }).click();
  await expect(row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: "이거요!" })).toBeVisible();
  await expect(page.getByText("아직 모두 0표예요. 첫 표를 골라 주세요!")).toBeVisible();
  await expect(page.getByText("현재 1위")).toHaveCount(0);
  await expect(page.locator("#candidates .ui-row")).toHaveCount(10);
  await expect(page.locator("#candidates .ui-row").first().getByRole("heading", { name: "바쁜 척 가짜 터미널" })).toBeVisible();
});

test("failed vote rolls the optimistic change back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state: VoteState = { counts: {}, voted: new Set(), failVote: true };
  await mockPlaza(page, state);
  await page.goto("/");
  await row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: /이거요/ }).click();
  await expect(row(page, "실시간 월급 루팡 카운터").getByRole("button", { name: "이거요!" })).toBeVisible();
  await expect(page.getByText("아직 모두 0표예요. 첫 표를 골라 주세요!")).toBeVisible();
  await expect(page.getByText("현재 1위")).toHaveCount(0);
  await expect(page.locator("#candidates .ui-row").first().getByRole("heading", { name: "바쁜 척 가짜 터미널" })).toBeVisible();
});
