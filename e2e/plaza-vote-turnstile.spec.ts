import { expect, test } from "@playwright/test";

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

test("vote and cancel use a fresh turnstile token each time", async ({ page }) => {
  const tokens: string[] = [];
  const state = { voted: false, voteCount: 0 };

  await page.addInitScript(() => {
    const state = { issued: 0 };
    (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued = () => state.issued;
    window.turnstile = {
      render: (_element, options) => {
        state.issued += 1;
        const token = `token-${state.issued}`;
        const callback = options.callback;
        if (typeof callback === "function") callback(token);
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
        week: WEEK,
        submission: { weekId: WEEK.id, label: WEEK.label, queued: false },
        proposals: [
          {
            id: "seed-candidate-lunch",
            weekId: WEEK.id,
            title: "점심 메뉴 룰렛",
            detail: "",
            proposerName: "운영자",
            status: "voting",
            impossibleReason: null,
            impossibleComment: null,
            voteCount: state.voteCount,
            carryCount: 0,
            carryRank: null,
            category: null,
            featureId: null,
            shippedAt: null,
            createdAt: "2027-01-02T03:00:00.000Z",
            operatorMade: true,
          },
        ],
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
      body: JSON.stringify({ votes: state.voted ? ["seed-candidate-lunch"] : [] }),
    });
  });
  await page.route("**/api/proposals/seed-candidate-lunch/vote", async (route) => {
    const body = route.request().postDataJSON() as { turnstileToken?: string };
    tokens.push(body.turnstileToken ?? "");
    state.voted = !state.voted;
    state.voteCount = state.voted ? 1 : 0;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ voted: state.voted, voteCount: state.voteCount }),
    });
  });

  await page.goto("/");
  const vote = page.getByRole("button", { name: /이거요/ });
  await expect(vote).toBeVisible();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued())).toBe(0);

  await vote.click();
  await expect(page.getByRole("button", { name: /투표함/ })).toBeVisible();
  await expect.poll(() => tokens.length).toBe(1);
  await expect
    .poll(async () => page.evaluate(() => (window as unknown as { __turnstileIssued: () => number }).__turnstileIssued()))
    .toBeGreaterThanOrEqual(2);

  await page.getByRole("button", { name: /투표함/ }).click();
  await expect(page.getByRole("button", { name: /이거요/ })).toBeVisible();
  await expect.poll(() => tokens.length).toBe(2);

  expect(tokens[0]).toBeTruthy();
  expect(tokens[1]).toBeTruthy();
  expect(tokens[0]).not.toBe(tokens[1]);
  expect(tokens[1]).toBe("token-2");
});
