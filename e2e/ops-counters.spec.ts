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

async function mockPublicApis(page: Page): Promise<void> {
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
            voteCount: 0,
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
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ votes: [] }) });
  });
  await page.route("**/api/hall", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ entries: [] }) });
  });
}

test("a network-failed vote sends one vote_network beacon", async ({ page }) => {
  await mockPublicApis(page);
  const events: string[] = [];
  await page.route("**/api/proposals/*/vote", async (route) => {
    await route.abort("failed");
  });
  await page.route("**/api/events", async (route) => {
    events.push(route.request().postData() ?? "");
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/api/ref", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/");
  await page.getByRole("button", { name: /이거요/ }).click();
  await expect.poll(() => events.length).toBe(1);
  expect(events[0]).toContain("vote_network");
});

test("the first visit counts once and in-tab navigation does not count again", async ({ page }) => {
  await mockPublicApis(page);
  const visits: string[] = [];
  const turnstile: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("challenges.cloudflare.com") || request.url().includes("turnstile")) {
      turnstile.push(request.url());
    }
  });
  await page.route("**/api/ref", async (route) => {
    visits.push(route.request().postData() ?? "");
    await route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/");
  await expect.poll(() => visits.length).toBe(1);
  expect(visits[0]).toContain("direct");
  expect(turnstile).toEqual([]);

  await page.getByRole("link", { name: "명예의 전당" }).click();
  await expect(page).toHaveURL(/\/hall$/);
  await page.waitForTimeout(300);
  expect(visits).toHaveLength(1);
});
