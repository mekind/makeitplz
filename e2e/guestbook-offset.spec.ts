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
