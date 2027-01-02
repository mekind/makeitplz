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

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("390 first screen shows the propose button and the first vote button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page);
  await page.goto("/");
  const cta = page.getByRole("button", { name: "+ 기능 제안하기" });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute("aria-expanded", "false");
  const measured = await page.evaluate(() => {
    const button = document.querySelector(".propose-cta-btn");
    const vote = [...document.querySelectorAll("#candidates .ui-btn--vote")].find((node) =>
      (node.textContent ?? "").includes("이거요!"),
    );
    if (!(button instanceof HTMLElement) || !(vote instanceof HTMLElement)) {
      return { buttonY: -1, voteBottom: -1 };
    }
    const buttonRect = button.getBoundingClientRect();
    const voteRect = vote.getBoundingClientRect();
    return { buttonY: buttonRect.top, voteBottom: voteRect.bottom, voteY: voteRect.top, voteH: voteRect.height };
  });
  console.log(
    `390 propose y=${measured.buttonY.toFixed(1)} vote y=${measured.voteY?.toFixed(1)} h=${measured.voteH?.toFixed(1)} bottom=${measured.voteBottom.toFixed(1)}`,
  );
  expect(measured.buttonY).toBeGreaterThanOrEqual(252);
  expect(measured.buttonY).toBeLessThanOrEqual(300);
  expect(measured.voteBottom).toBeLessThanOrEqual(844);
});

test("390 propose button opens the form and focuses the title", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page);
  await page.goto("/");
  await page.getByRole("button", { name: "+ 기능 제안하기" }).click();
  const title = page.locator(".propose-mobile input").first();
  await expect(page.locator(".propose-mobile")).toBeVisible();
  await expect(title).toBeFocused();
  await expect(page.getByRole("button", { name: "+ 기능 제안하기" })).toHaveCount(0);
});

test("390 successful submit scrolls the approval notice into view", async ({ page }) => {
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
  await page.getByRole("button", { name: "+ 기능 제안하기" }).click();
  await page.locator(".propose-mobile input").first().fill("새로고침하면 칭찬해 주는 버튼");
  await page.getByRole("button", { name: "이거 만들어주세요" }).click();
  const notice = page.locator(".plaza-notices-mobile .pending-share-notice");
  await expect(notice).toContainText("확인 후 광장에 공개돼요");
  await expect(page.locator(".propose-mobile")).toHaveCount(0);
  await expect
    .poll(async () => {
      const box = await notice.boundingBox();
      if (!box) return false;
      return box.y >= 56 && box.y + box.height <= 844;
    })
    .toBe(true);
});

test("1280 sidebar propose title is 20px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await mockPlaza(page);
  await page.goto("/");
  const title = page.locator(".plaza-side-desktop .propose h2");
  await expect(title).toHaveText("기능 제안하기");
  await expect(title).toBeVisible();
  const size = await title.evaluate((node) => getComputedStyle(node).fontSize);
  expect(size).toBe("20px");
  const border = await page.locator(".propose-panel").evaluate((node) => {
    const style = getComputedStyle(node);
    return { width: style.borderTopWidth, color: style.borderTopColor };
  });
  expect(border.width).toBe("2px");
});

test("390 has a single mobile propose entry", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "+ 기능 제안하기" })).toHaveCount(1);
  await expect(page.locator(".propose-mobile-slot")).toHaveCount(1);
  await expect(page.locator("#candidates .propose-cta-btn, #candidates .propose-entry")).toHaveCount(0);
});

test("390 focused propose form stays visible when the keyboard shrinks the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPlaza(page);
  await page.goto("/");
  await page.getByRole("button", { name: "+ 기능 제안하기" }).click();
  const title = page.locator(".propose-mobile input").first();
  await expect(title).toBeFocused();
  await page.setViewportSize({ width: 390, height: 420 });
  await expect
    .poll(async () => {
      return page.evaluate(() => {
        const input = document.querySelector(".propose-mobile input");
        const submit = document.querySelector('.propose-mobile button[type="submit"]');
        const viewport = window.visualViewport;
        if (!(input instanceof HTMLElement) || !(submit instanceof HTMLElement) || !viewport) return false;
        const top = viewport.offsetTop;
        const bottom = top + viewport.height;
        const inputRect = input.getBoundingClientRect();
        const submitRect = submit.getBoundingClientRect();
        return inputRect.top >= top && inputRect.bottom <= bottom && submitRect.top >= top && submitRect.bottom <= bottom;
      });
    })
    .toBe(true);
});

for (const viewport of [
  { width: 320, height: 844 },
  { width: 360, height: 844 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`${viewport.width} ${theme} propose copy stays on one line without overflow`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await setTheme(page, theme);
      await mockPlaza(page);
      await page.goto("/");
      await assertNoHorizontalOverflow(page);
      if (viewport.width < 900) {
        const cta = page.locator(".propose-cta-btn");
        await expect(cta).toBeVisible();
        const textLines = await cta.evaluate((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return range.getClientRects().length;
        });
        expect(textLines).toBe(1);
        const clipped = await cta.evaluate((node) => node.scrollWidth - node.clientWidth);
        expect(clipped).toBeLessThanOrEqual(1);
      } else {
        await expect(page.locator(".plaza-side-desktop .propose h2")).toBeVisible();
      }
    });
  }
}
