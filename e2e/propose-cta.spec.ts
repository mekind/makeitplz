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
] as const;

const SECTION_TITLE = "다음에 붙일 기능, 한 줄로 제안해 주세요";
const PLACEHOLDER = "예: 새로고침하면 칭찬해 주는 버튼";

const VOTE_TOP_LIMIT = {
  "390x844": 610,
  "1280x800": 544,
  "320x800": 701,
} as const;

function proposals() {
  return SEEDS.map(([id, title], index) => ({
    id,
    weekId: WEEK.id,
    title,
    detail: "",
    proposerName: "운영자",
    status: "voting",
    impossibleReason: null,
    impossibleComment: null,
    voteCount: 0,
    carryCount: 0,
    carryRank: null,
    category: null,
    featureId: null,
    shippedAt: null,
    createdAt: `2027-01-02T03:${String(index).padStart(2, "0")}:00.000Z`,
    operatorMade: true,
  }));
}

async function mockPlaza(page: Page, requireApproval = true): Promise<void> {
  await page.route("**/api/home", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        week: WEEK,
        submission: { weekId: WEEK.id, label: WEEK.label, queued: false },
        proposals: proposals(),
        excluded: [],
        settings: { writesFrozen: false, requireApproval },
        pendingTie: false,
        buildPhase: "voting",
        previousBuild: null,
        previousBuilds: [],
        turnstileSiteKey: null,
      }),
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

async function setTheme(page: Page, theme: "light" | "dark"): Promise<void> {
  await page.addInitScript((next) => {
    localStorage.setItem("makeitplz.lab", JSON.stringify({ theme: next, pixelPet: false, sparkles: false }));
  }, theme);
}

async function visibleProposalForms(page: Page): Promise<number> {
  return page.locator("form").evaluateAll((forms) =>
    forms.filter((form) => {
      const style = getComputedStyle(form);
      const rect = form.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0 && form.querySelector('input[placeholder]');
    }).length,
  );
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const) {
  test(`${viewport.width} shows one always-open proposal section`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockPlaza(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: SECTION_TITLE })).toBeVisible();
    const input = page.locator(".plaza-proposal input").first();
    await expect(input).toBeVisible();
    await expect(input).toHaveAttribute("placeholder", PLACEHOLDER);
    await expect(input).not.toBeFocused();
    await expect(page.getByRole("button", { name: "이거 만들어주세요" })).toBeVisible();
    await expect(page.getByText("운영자 확인 후 광장에 공개돼요.")).toBeVisible();
    await expect(page.getByRole("button", { name: "+ 설명·닉네임 더 적기" })).toBeVisible();
    expect(await visibleProposalForms(page)).toBe(1);
    await input.fill("새로고침하면 칭찬해 주는 버튼");
    await expect(input).toHaveValue("새로고침하면 칭찬해 주는 버튼");
  });
}

test("390 successful submit keeps the form open and shows the approval notice under the title", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page, true);
  await page.route("**/api/proposals", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ pending: true, queued: false }),
    });
  });
  await page.goto("/");
  const input = page.locator(".plaza-proposal input").first();
  await input.fill("새로고침하면 칭찬해 주는 버튼");
  await page.getByRole("button", { name: "이거 만들어주세요" }).click();
  const title = page.getByRole("heading", { name: SECTION_TITLE });
  const notice = page.locator(".plaza-proposal .pending-share-notice");
  await expect(notice).toContainText("확인 후 광장에 공개돼요. 승인되면 제안 링크를 공유할 수 있어요.");
  await expect(input).toBeVisible();
  const order = await page.evaluate(() => {
    const heading = document.querySelector("#plaza-proposal-title");
    const pending = document.querySelector(".plaza-proposal .pending-share-notice");
    if (!(heading instanceof HTMLElement) || !(pending instanceof HTMLElement)) return false;
    return Boolean(heading.compareDocumentPosition(pending) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(order).toBe(true);
  await expect(title).toBeVisible();
  expect(await visibleProposalForms(page)).toBe(1);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
  { width: 320, height: 800 },
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`${viewport.width}x${viewport.height} ${theme} first vote button stays in the first screen`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await setTheme(page, theme);
      await mockPlaza(page);
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      const measured = await page.evaluate(() => {
        const vote = [...document.querySelectorAll("#candidates .ui-btn--vote")].find((node) =>
          (node.textContent ?? "").includes("이거요!"),
        );
        if (!(vote instanceof HTMLElement)) return { top: -1, bottom: -1, overflow: 99, forms: 0 };
        const rect = vote.getBoundingClientRect();
        const forms = [...document.querySelectorAll("form")].filter((form) => {
          const style = getComputedStyle(form);
          const box = form.getBoundingClientRect();
          return style.display !== "none" && box.width > 0 && box.height > 0 && Boolean(form.querySelector("input[placeholder]"));
        }).length;
        return {
          top: rect.top,
          bottom: rect.bottom,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          forms,
        };
      });
      const key = `${viewport.width}x${viewport.height}` as keyof typeof VOTE_TOP_LIMIT;
      console.log(
        `${viewport.width}x${viewport.height} ${theme} voteTop=${measured.top.toFixed(1)} voteBottom=${measured.bottom.toFixed(1)}`,
      );
      expect(measured.top).toBeGreaterThan(0);
      expect(measured.top).toBeLessThanOrEqual(VOTE_TOP_LIMIT[key]);
      expect(measured.bottom).toBeLessThanOrEqual(viewport.height);
      expect(measured.overflow).toBeLessThanOrEqual(1);
      expect(measured.forms).toBe(1);
    });
  }
}
