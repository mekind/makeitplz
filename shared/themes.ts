/**
 * Per-round plaza theme. Keyed by week id (Monday).
 * Rounds without an entry show nothing.
 */
export const ROUND_THEMES: Readonly<Record<string, string>> = {
  "2027-01-04": "쓸모없지만 웃긴 작은 기능",
};

export function roundTheme(weekId: string): string | null {
  return ROUND_THEMES[weekId] ?? null;
}
