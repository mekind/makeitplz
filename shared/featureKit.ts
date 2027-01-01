/**
 * Weekly feature kit — shared ids and caps.
 * Client registry and worker allowlist both use FEATURE_API_IDS.
 * `_template` is API-allowed for the copy-paste example but not registered in the gallery.
 */

export const FEATURE_KV_VALUE_MAX_BYTES = 2048;
export const FEATURE_KV_MAX_KEYS = 32;

/** Default per-feature write rate limits (bucket `f:<featureId>`). */
export const FEATURE_RATE_LIMITS = {
  per10Min: 40,
  perDay: 200,
} as const;

/** LLM daily call cap when a monthly budget is enabled. */
export const LLM_DAILY_CALL_CAP = 20;

/** Settings keys. */
export const FEATURE_OFF_PREFIX = "feature_off:";
export const LLM_MONTHLY_BUDGET_KEY = "llm_monthly_budget";
export const LLM_OFF_KEY = "llm_off";

/**
 * Feature ids allowed to call `/api/f/:feature/*`.
 * Add new weekly feature ids here when they need server helpers.
 */
export const FEATURE_API_IDS = [
  "_template",
  "w00-pomodoro",
  "w00-pixel-pet",
  "w00-guestbook",
] as const;

export type FeatureApiId = (typeof FEATURE_API_IDS)[number];

export function isAllowedFeatureId(id: string): id is FeatureApiId {
  return (FEATURE_API_IDS as readonly string[]).includes(id);
}

export function featureOffKey(featureId: string): string {
  return `${FEATURE_OFF_PREFIX}${featureId}`;
}

export type FeatureRound = 1 | 2 | 3 | 4;

/** Client helper: drop features whose ids appear in `/api/f/status`.off */
export function filterOffFeatures<T extends { id: string }>(items: readonly T[], offIds: readonly string[]): T[] {
  if (offIds.length === 0) return [...items];
  const blocked = new Set(offIds);
  return items.filter((item) => !blocked.has(item.id));
}
