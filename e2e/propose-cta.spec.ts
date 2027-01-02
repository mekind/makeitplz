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

async function mockTurnstile(page: Page, autoComplete: boolean): Promise<void> {
  await page.addInitScript((complete) => {
    const state = { renders: 0, callbacks: [] as Array<(token: string) => void> };
    (window as unknown as { __turnstileState: typeof state }).__turnstileState = state;
    window.turnstile = {
      render: (_element, options) => {
        state.renders += 1;
        const callback = options.callback;
        if (typeof callback === "function") {
          if (complete) callback(`token-${state.renders}`);
          else state.callbacks.push(callback as (token: string) => void);
        }
        return `widget-${state.renders}`;
      },
      remove: () => undefined,
    };
  }, autoComplete);
}

async function mockPlaza(page: Page, requireApproval = true): Promise<void> {
  await mockTurnstile(page, true);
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
        turnstileSiteKey: "e2e-site-key",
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
      if (viewport.width === 390) expect(measured.top).toBeLessThanOrEqual(575);
      if (viewport.width === 320) expect(measured.top).toBeLessThanOrEqual(650);
      expect(measured.bottom).toBeLessThanOrEqual(viewport.height);
      expect(measured.overflow).toBeLessThanOrEqual(1);
      expect(measured.forms).toBe(1);
      await expect(page.locator(".plaza-proposal .form-theme-hint")).toHaveCount(0);
      await expect(page.locator(".plaza-proposal .turnstile-hint")).toBeVisible();
    });
  }
}

test("390 extra fields toggle keeps typed values after collapse and submit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page, true);
  let posted: { detail?: string; proposerName?: string } | null = null;
  await page.route("**/api/proposals", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    posted = route.request().postDataJSON() as { detail?: string; proposerName?: string };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ pending: true, queued: false }),
    });
  });
  await page.goto("/");
  const toggle = page.locator(".propose-extra");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAttribute("aria-controls", "propose-extra-fields");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveText("− 설명·닉네임 접기");
  await page.getByPlaceholder("조금만 더 설명해도 좋아요 (선택)").fill("새로고침할 때마다");
  await page.getByPlaceholder("닉네임 · 비우면 익명").fill("광장손님");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveText("+ 설명·닉네임 더 적기");
  await expect(page.locator("#propose-extra-fields")).toBeHidden();
  await toggle.click();
  await expect(page.getByPlaceholder("조금만 더 설명해도 좋아요 (선택)")).toHaveValue("새로고침할 때마다");
  await expect(page.getByPlaceholder("닉네임 · 비우면 익명")).toHaveValue("광장손님");
  await toggle.click();
  await page.locator(".plaza-proposal input").first().fill("새로고침하면 칭찬해 주는 버튼");
  await page.getByRole("button", { name: "이거 만들어주세요" }).click();
  await expect(page.locator(".plaza-proposal .pending-share-notice")).toBeVisible();
  expect(posted).toMatchObject({ detail: "새로고침할 때마다", proposerName: "광장손님" });
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 320, height: 800 },
] as const) {
  test(`${viewport.width} fallback Korean font keeps the first vote button in range`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockPlaza(page);
    await page.goto("/");
    await page.addStyleTag({
      content:
        'html, body, button, input, textarea, h1, h2, p, summary, span { font-family: "WenQuanYi Micro Hei", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif !important; }',
    });
    await page.evaluate(() => document.fonts.ready);
    const measured = await page.evaluate(() => {
      const title = document.querySelector(".plaza-proposal h2");
      const approval = document.querySelector(".propose-approval");
      const hint = document.querySelector(".plaza-proposal .turnstile-hint");
      const vote = [...document.querySelectorAll("#candidates .ui-btn--vote")].find((node) =>
        (node.textContent ?? "").includes("이거요!"),
      );
      const lines = (node: Element | null) => {
        if (!(node instanceof HTMLElement)) return 0;
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getClientRects().length;
      };
      return {
        top: vote instanceof HTMLElement ? vote.getBoundingClientRect().top : -1,
        titleLines: lines(title),
        approvalLines: lines(approval),
        hintLines: lines(hint),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    const limit = viewport.width === 390 ? 610 : 701;
    console.log(
      `${viewport.width} fallback voteTop=${measured.top.toFixed(1)} titleLines=${measured.titleLines} approvalLines=${measured.approvalLines}`,
    );
    expect(measured.titleLines).toBe(1);
    expect(measured.approvalLines).toBe(1);
    expect(measured.hintLines).toBe(1);
    expect(measured.top).toBeGreaterThan(0);
    expect(measured.top).toBeLessThanOrEqual(limit);
    expect(measured.overflow).toBeLessThanOrEqual(1);
  });
}

test("320 wide Korean fallback keeps the extra toggle clear of submit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await mockPlaza(page);
  await page.goto("/");
  await page.addStyleTag({
    content:
      'html, body, button, input, textarea, h1, h2, p, summary, span { font-family: "Nanum Gothic", "Malgun Gothic", "WenQuanYi Micro Hei", sans-serif !important; }',
  });
  await page.evaluate(() => document.fonts.ready);
  const toggle = page.locator(".propose-extra");
  const submit = page.getByRole("button", { name: "이거 만들어주세요" });

  async function expectSeparated(state: "collapsed" | "expanded") {
    const toggleBox = await toggle.boundingBox();
    const submitBox = await submit.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(submitBox).not.toBeNull();
    if (!toggleBox || !submitBox) return;
    const overlapX = Math.min(toggleBox.x + toggleBox.width, submitBox.x + submitBox.width) - Math.max(toggleBox.x, submitBox.x);
    const overlapY = Math.min(toggleBox.y + toggleBox.height, submitBox.y + submitBox.height) - Math.max(toggleBox.y, submitBox.y);
    console.log(
      `320 fallback ${state} toggle=${toggleBox.x.toFixed(1)}+${toggleBox.width.toFixed(1)} submit=${submitBox.x.toFixed(1)} gap=${(submitBox.x - (toggleBox.x + toggleBox.width)).toFixed(1)}`,
    );
    expect(toggleBox.height).toBeGreaterThanOrEqual(44);
    expect(submitBox.height).toBeGreaterThanOrEqual(44);
    expect(overlapX <= 0 || overlapY <= 0).toBe(true);
    expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(submitBox.x);
  }

  await expect(toggle).toHaveText("+ 설명·닉네임 더 적기");
  await expectSeparated("collapsed");
  await toggle.click();
  await expect(toggle).toHaveText("− 설명·닉네임 접기");
  await expectSeparated("expanded");
});

test("leaving the plaza after proposal focus still lets guestbook request a token", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockTurnstile(page, false);
  await page.route("**/api/home", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        week: WEEK,
        submission: { weekId: WEEK.id, label: WEEK.label, queued: false },
        proposals: proposals(),
        excluded: [],
        settings: { writesFrozen: false, requireApproval: true },
        pendingTie: false,
        buildPhase: "voting",
        previousBuild: null,
        previousBuilds: [],
        turnstileSiteKey: "e2e-site-key",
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
  await page.route("**/api/guestbook", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ entries: [] }),
      });
      return;
    }
    const body = route.request().postDataJSON() as { turnstileToken?: string };
    expect(body.turnstileToken).toBeTruthy();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        entry: { id: "guest-1", nickname: "익명", message: "안녕하세요", createdAt: "2027-01-02T04:00:00.000Z" },
      }),
    });
  });

  await page.goto("/");
  await page.locator(".plaza-proposal input").first().focus();
  await expect
    .poll(async () => page.evaluate(() => (window as unknown as { __turnstileState: { renders: number } }).__turnstileState.renders))
    .toBeGreaterThan(0);

  await page.goto("/gallery/w00-guestbook");
  await page.getByPlaceholder("한 줄만 적어 주세요").fill("안녕하세요");
  const posted = page.waitForRequest((request) => request.url().includes("/api/guestbook") && request.method() === "POST");
  await page.getByRole("button", { name: "남기기" }).click();
  await expect
    .poll(async () =>
      page.evaluate(
        () => (window as unknown as { __turnstileState: { callbacks: unknown[] } }).__turnstileState.callbacks.length,
      ),
    )
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    const state = (window as unknown as { __turnstileState: { callbacks: Array<(token: string) => void> } }).__turnstileState;
    for (const callback of state.callbacks.splice(0)) callback("guest-token");
  });
  const request = await posted;
  expect((request.postDataJSON() as { turnstileToken?: string }).turnstileToken).toBe("guest-token");
});
