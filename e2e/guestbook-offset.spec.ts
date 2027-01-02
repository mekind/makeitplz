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
