import { expect, test, type Page } from "@playwright/test";

type Viewport = { width: number; height: number };

const VIEWPORTS = {
  mobile: { width: 390, height: 844 },
  desktop: { width: 1280, height: 800 },
} as const;

const NAV: Record<string, string> = {
  "/": "광장",
  "/gallery": "박물관",
  "/hall": "명예의 전당",
};

async function scrollY(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

async function maxScroll(page: Page): Promise<number> {
  return page.evaluate(() => {
    const height = document.scrollingElement?.scrollHeight ?? document.documentElement.scrollHeight;
    return Math.max(0, height - window.innerHeight);
  });
}

async function ensureTallEnough(page: Page, y: number): Promise<void> {
  // Local prelaunch plaza is shorter than the QA offsets, so the e2e adds a
  // spacer only when the real page cannot reach the requested scrollY.
  await page.evaluate((target) => {
    const max = Math.max(
      0,
      (document.scrollingElement?.scrollHeight ?? document.documentElement.scrollHeight) -
        window.innerHeight,
    );
    if (max >= target + 8) return;
    let spacer = document.getElementById("e2e-scroll-spacer");
    if (!spacer) {
      spacer = document.createElement("div");
      spacer.id = "e2e-scroll-spacer";
      document.body.appendChild(spacer);
    }
    const need = target + 8 - max;
    spacer.style.height = `${Math.max(spacer.getBoundingClientRect().height, 0) + need}px`;
  }, y);
}

async function waitForPath(page: Page, path: string): Promise<void> {
  await page.waitForFunction((expected) => location.pathname === expected, path);
}

async function gotoSection(page: Page, path: string): Promise<void> {
  await page.getByRole("navigation", { name: "주요" }).getByRole("link", { name: NAV[path] }).click();
  await waitForPath(page, path);
}

async function runBackScenario(
  page: Page,
  viewport: Viewport,
  from: string,
  y: number,
  to: string,
): Promise<{ original: number; after: number; later: number }> {
  await page.setViewportSize(viewport);
  await page.goto(from, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await ensureTallEnough(page, y);
  await page.evaluate((target) => window.scrollTo(0, target), y);
  await page.waitForFunction((target) => Math.abs(window.scrollY - target) <= 5, y);
  // Let the continuous recorder persist the offset before leaving.
  await page.waitForTimeout(50);
  const original = await scrollY(page);

  await gotoSection(page, to);
  await page.evaluate(() => {
    const w = window as Window & { __backFirstFrame?: Promise<number> };
    w.__backFirstFrame = new Promise<number>((resolve) => {
      window.addEventListener(
        "popstate",
        () => {
          requestAnimationFrame(() => resolve(window.scrollY));
        },
        { once: true },
      );
    });
  });
  await page.goBack();
  const after = await page.evaluate(() => {
    const w = window as Window & { __backFirstFrame?: Promise<number> };
    return w.__backFirstFrame ?? Promise.resolve(-1);
  });
  await waitForPath(page, from);
  await page.waitForTimeout(2000);
  const later = await scrollY(page);
  return { original, after, later };
}

const scenarios: Array<{
  name: string;
  viewport: Viewport;
  from: string;
  y: number;
  to: string;
}> = [
  { name: "390 plaza 600 → museum → Back", viewport: VIEWPORTS.mobile, from: "/", y: 600, to: "/gallery" },
  { name: "390 museum 240 → hall → Back", viewport: VIEWPORTS.mobile, from: "/gallery", y: 240, to: "/hall" },
  { name: "390 museum 360 → plaza → Back", viewport: VIEWPORTS.mobile, from: "/gallery", y: 360, to: "/" },
  { name: "1280 plaza 600 → museum → Back", viewport: VIEWPORTS.desktop, from: "/", y: 600, to: "/gallery" },
  { name: "1280 museum 240 → hall → Back", viewport: VIEWPORTS.desktop, from: "/gallery", y: 240, to: "/hall" },
  { name: "1280 museum 240 → plaza → Back", viewport: VIEWPORTS.desktop, from: "/gallery", y: 240, to: "/" },
  { name: "1280 museum 120 → hall → Back", viewport: VIEWPORTS.desktop, from: "/gallery", y: 120, to: "/hall" },
];

async function runFeatureSwitchBack(
  page: Page,
  viewport: Viewport,
  y: number,
): Promise<{ original: number; after: number; later: number }> {
  await page.setViewportSize(viewport);
  await page.goto("/gallery", { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await ensureTallEnough(page, y);
  await page.evaluate((target) => window.scrollTo(0, target), y);
  await page.waitForFunction((target) => Math.abs(window.scrollY - target) <= 5, y);
  await page.waitForTimeout(50);
  await page.locator(".feature-card").nth(1).click();
  await page.waitForFunction(() => location.pathname.startsWith("/gallery/"));
  await page.waitForTimeout(50);
  const original = await scrollY(page);

  await gotoSection(page, "/hall");
  await page.evaluate(() => {
    const w = window as Window & { __backFirstFrame?: Promise<number> };
    w.__backFirstFrame = new Promise<number>((resolve) => {
      window.addEventListener(
        "popstate",
        () => {
          requestAnimationFrame(() => resolve(window.scrollY));
        },
        { once: true },
      );
    });
  });
  await page.goBack();
  const after = await page.evaluate(() => {
    const w = window as Window & { __backFirstFrame?: Promise<number> };
    return w.__backFirstFrame ?? Promise.resolve(-1);
  });
  await page.waitForFunction(() => location.pathname.startsWith("/gallery"));
  await page.waitForTimeout(2000);
  const later = await scrollY(page);
  return { original, after, later };
}

test.describe("Back restores scrollY", () => {
  for (const scenario of scenarios) {
    test(scenario.name, async ({ page }) => {
      const result = await runBackScenario(page, scenario.viewport, scenario.from, scenario.y, scenario.to);
      console.log(
        `${scenario.name}: original=${result.original} after=${result.after} later=${result.later} max=${await maxScroll(page)}`,
      );
      expect(Math.abs(result.after - result.original)).toBeLessThanOrEqual(5);
      expect(Math.abs(result.later - result.original)).toBeLessThanOrEqual(5);
    });
  }

  for (const viewport of [VIEWPORTS.mobile, VIEWPORTS.desktop]) {
    const name = `${viewport.width} museum feature → hall → Back`;
    test(name, async ({ page }) => {
      const result = await runFeatureSwitchBack(page, viewport, viewport.width === 390 ? 180 : 120);
      console.log(
        `${name}: original=${result.original} after=${result.after} later=${result.later} max=${await maxScroll(page)}`,
      );
      expect(Math.abs(result.after - result.original)).toBeLessThanOrEqual(5);
      expect(Math.abs(result.later - result.original)).toBeLessThanOrEqual(5);
    });
  }
});
