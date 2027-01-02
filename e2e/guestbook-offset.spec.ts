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
    const gap = await page.evaluate(() => {
      const header = document.querySelector(".site-header");
      const input = document.querySelector("input[placeholder='닉네임 · 비우면 익명']");
      if (!(header instanceof HTMLElement) || !(input instanceof HTMLElement)) return -1;
      return input.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
    });
    console.log(`${viewport.width} nickname gap=${gap}`);
    expect(gap).toBeGreaterThanOrEqual(8);
  });
}

const FOOTER_STARTS = [
  { width: 390, height: 844, path: "/" },
  { width: 390, height: 844, path: "/gallery" },
  { width: 360, height: 800, path: "/" },
  { width: 360, height: 800, path: "/gallery" },
] as const;

async function nicknameGap(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => {
    const header = document.querySelector(".site-header");
    const input = document.querySelector("input[placeholder='닉네임 · 비우면 익명']");
    if (!(header instanceof HTMLElement) || !(input instanceof HTMLElement)) return -1;
    return input.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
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
    const gapAt1s = await nicknameGap(page);
    console.log(`${start.width} ${place} gap@1s=${gapAt1s}`);
    expect(gapAt1s).toBeGreaterThanOrEqual(8);
    await page.waitForTimeout(1000);
    const gapAt2s = await nicknameGap(page);
    console.log(`${start.width} ${place} gap@2s=${gapAt2s}`);
    expect(gapAt2s).toBeGreaterThanOrEqual(8);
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
