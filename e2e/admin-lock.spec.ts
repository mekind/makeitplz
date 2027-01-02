import { expect, test } from "@playwright/test";

test("locked admin hides the 401 and does not call rollover", async ({ page }) => {
  let rolloverCalls = 0;
  await page.route("**/api/admin/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/api/admin/rollover")) rolloverCalls += 1;
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "관리자만 열 수 있어요.", code: "unauthorized" }),
    });
  });

  await page.goto("/admin");
  await expect(page.getByText("관리자만 들어올 수 있어요.")).toBeVisible();
  await expect(page.getByPlaceholder("관리자 토큰")).toBeVisible();
  await expect(page.locator(".form-error")).toHaveCount(0);
  await expect(page.getByText("관리자만 열 수 있어요.")).toHaveCount(0);
  expect(rolloverCalls).toBe(0);

  await page.getByPlaceholder("관리자 토큰").fill("wrong-token");
  await page.getByRole("button", { name: "토큰으로 열기" }).click();
  await expect(page.locator(".form-error")).toHaveText("토큰이 맞지 않아요.");
  await expect(page.locator(".form-error")).toHaveCount(1);
  expect(rolloverCalls).toBe(0);
});

test("admin lock still shows non-401 failures", async ({ page }) => {
  await page.route("**/api/admin/overview", async (route) => {
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: "서버가 잠시 멈췄어요.", code: "server" }),
    });
  });
  await page.goto("/admin");
  await expect(page.locator(".form-error")).toHaveText("서버가 잠시 멈췄어요.");
  await expect(page.getByPlaceholder("관리자 토큰")).toBeVisible();
});
