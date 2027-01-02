import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { width: 360, height: 844 },
  { width: 390, height: 844 },
  { width: 900, height: 844 },
  { width: 1280, height: 800 },
] as const;

for (const viewport of VIEWPORTS) {
  test(`${viewport.width} guestbook nickname clears the sticky header`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const link = page.locator(".footer-contact a", { hasText: "방명록" });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await page.waitForURL("**/gallery/w00-guestbook");
    const nickname = page.getByPlaceholder("닉네임 · 비우면 익명");
    await expect(nickname).toBeVisible();
    await page.waitForTimeout(300);
    const placement = await page.evaluate(() => {
      const header = document.querySelector(".site-header");
      const input = document.querySelector("input[placeholder='닉네임 · 비우면 익명']");
      if (!(header instanceof HTMLElement) || !(input instanceof HTMLElement)) return { gap: -1, inView: false };
      const rect = input.getBoundingClientRect();
      return {
        gap: rect.top - header.getBoundingClientRect().bottom,
        inView: rect.bottom <= window.innerHeight,
      };
    });
    console.log(`${viewport.width} nickname gap=${placement.gap} inView=${placement.inView}`);
    expect(placement.gap).toBeGreaterThanOrEqual(8);
    expect(placement.inView).toBe(true);
  });
}

const FOOTER_STARTS = [
  { width: 390, height: 844, path: "/" },
  { width: 390, height: 844, path: "/gallery" },
  { width: 360, height: 800, path: "/" },
  { width: 360, height: 800, path: "/gallery" },
  { width: 1280, height: 800, path: "/" },
  { width: 1280, height: 800, path: "/gallery" },
  { width: 1024, height: 768, path: "/" },
  { width: 1024, height: 768, path: "/gallery" },
  { width: 900, height: 844, path: "/" },
  { width: 900, height: 844, path: "/gallery" },
] as const;

async function nicknamePlacement(page: import("@playwright/test").Page): Promise<{ gap: number; inView: boolean }> {
  return page.evaluate(() => {
    const header = document.querySelector(".site-header");
    const input = document.querySelector("input[placeholder='닉네임 · 비우면 익명']");
    if (!(header instanceof HTMLElement) || !(input instanceof HTMLElement)) return { gap: -1, inView: false };
    const rect = input.getBoundingClientRect();
    return {
      gap: rect.top - header.getBoundingClientRect().bottom,
      inView: rect.bottom <= window.innerHeight,
    };
  });
}

for (const start of FOOTER_STARTS) {
  const place = start.path === "/" ? "plaza" : "museum";
  test(`${start.width}x${start.height} ${place} footer bottom guestbook keeps nickname clear at 1s and 2s`, async ({ page }) => {
    await page.setViewportSize({ width: start.width, height: start.height });
    await page.goto(start.path, { waitUntil: "networkidle" });
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const max = document.documentElement.scrollHeight - window.innerHeight;
          window.scrollTo(0, document.documentElement.scrollHeight);
          return max > 200 && Math.abs(window.scrollY - max) < 2;
        }),
      )
      .toBe(true);
    await page.locator(".footer-contact a", { hasText: "방명록" }).click();
    await page.waitForURL("**/gallery/w00-guestbook");
    await expect(page.getByPlaceholder("닉네임 · 비우면 익명")).toBeVisible();
    await page.waitForTimeout(1000);
    const at1s = await nicknamePlacement(page);
    console.log(`${start.width} ${place} gap@1s=${at1s.gap} inView=${at1s.inView}`);
    expect(at1s.gap).toBeGreaterThanOrEqual(8);
    expect(at1s.inView).toBe(true);
    await page.waitForTimeout(1000);
    const at2s = await nicknamePlacement(page);
    console.log(`${start.width} ${place} gap@2s=${at2s.gap} inView=${at2s.inView}`);
    expect(at2s.gap).toBeGreaterThanOrEqual(8);
    expect(at2s.inView).toBe(true);
  });
}

const LONG_WEEK = {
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

const LONG_SEEDS = [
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

async function mockLongPlazaWithTurnstile(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { issued: 0 };
    (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued = () => state.issued;
    window.turnstile = {
      render: (element) => {
        state.issued += 1;
        const box = document.createElement("div");
        box.textContent = "Verify you are human";
        box.style.cssText = "width:300px;height:65px";
        element.appendChild(box);
        return `widget-${state.issued}`;
      },
      remove: () => undefined,
    };
  });
  await page.route("**/api/home", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        week: LONG_WEEK,
        submission: { weekId: LONG_WEEK.id, label: LONG_WEEK.label, queued: false },
        proposals: LONG_SEEDS.map(([id, title], index) => ({
          id,
          weekId: LONG_WEEK.id,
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
        })),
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
      body: JSON.stringify({ votes: [] }),
    });
  });
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const) {
  test(`${viewport.width} long plaza with turnstile keeps footer guestbook nickname clear`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockLongPlazaWithTurnstile(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "점심 메뉴 룰렛" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued())).toBe(0);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const max = document.documentElement.scrollHeight - window.innerHeight;
          window.scrollTo(0, document.documentElement.scrollHeight);
          return max > 200 && Math.abs(window.scrollY - max) < 2;
        }),
      )
      .toBe(true);
    await page.locator(".footer-contact a", { hasText: "방명록" }).click();
    await page.waitForURL("**/gallery/w00-guestbook");
    await expect(page.getByPlaceholder("닉네임 · 비우면 익명")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued())).toBe(0);
    await page.waitForTimeout(1000);
    const at1s = await nicknamePlacement(page);
    console.log(`${viewport.width} long plaza gap@1s=${at1s.gap} inView=${at1s.inView}`);
    expect(at1s.gap).toBeGreaterThanOrEqual(8);
    expect(at1s.inView).toBe(true);
    await page.waitForTimeout(1000);
    const at2s = await nicknamePlacement(page);
    console.log(`${viewport.width} long plaza gap@2s=${at2s.gap} inView=${at2s.inView}`);
    expect(at2s.gap).toBeGreaterThanOrEqual(8);
    expect(at2s.inView).toBe(true);
  });
}

test("1280 museum feature switch keeps scroll position", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/gallery", { waitUntil: "networkidle" });
  await page.evaluate(() => window.scrollTo(0, 160));
  await page.waitForTimeout(80);
  const before = await page.evaluate(() => window.scrollY);
  await page.locator(".feature-card", { hasText: "포모도로" }).evaluate((card) => {
    if (card instanceof HTMLElement) card.click();
  });
  await page.waitForURL("**/gallery/w00-pomodoro");
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => window.scrollY);
  console.log(`1280 museum feature switch ${before} -> ${after}`);
  expect(after).toBe(before);
});
