/**
 * Per-round plaza theme. Keyed by week id (Monday).
 * Rounds without an entry show nothing.
 * Optional nextNote is small muted copy under the theme line for that round only.
 */

import { ROUND_1_THEME_NEXT_NOTE } from "./copy";

export type RoundThemeEntry = {
  label: string;
  nextNote?: string;
};

export const ROUND_THEMES: Readonly<Record<string, RoundThemeEntry>> = {
  "2027-01-04": {
    label: "쓸모없지만 웃긴 작은 기능",
    nextNote: ROUND_1_THEME_NEXT_NOTE,
  },
};

export function roundTheme(weekId: string): string | null {
  return ROUND_THEMES[weekId]?.label ?? null;
}

export function roundThemeNextNote(weekId: string): string | null {
  return ROUND_THEMES[weekId]?.nextNote ?? null;
}
