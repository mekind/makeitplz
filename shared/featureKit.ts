/**
 * Weekly feature kit — shared ids and caps.
 * Server KV allowlists live in `worker/features/manifest.ts`.
 */

export const FEATURE_KV_VALUE_MAX_BYTES = 2048;
export const FEATURE_KV_MAX_KEYS = 32;

/** Default per-feature write rate limits (bucket `f:<featureId>`). */
export const FEATURE_RATE_LIMITS = {
  per10Min: 40,
  perDay: 200,
} as const;

/** Global write cap across all features, per IP hash, per KST day. */
export const FEATURE_GLOBAL_WRITE_DAILY_CAP = 400;

/** LLM daily call caps. Global covers every feature and actor. */
export const LLM_DAILY_CALL_CAP = 20;
export const LLM_ACTOR_DAILY_CALL_CAP = 10;

export const FEATURE_OFF_PREFIX = "feature_off:";
export const LLM_MONTHLY_BUDGET_KEY = "llm_monthly_budget";
export const LLM_OFF_KEY = "llm_off";
export const GUESTBOOK_FEATURE_ID = "w00-guestbook";
export const PIXEL_PET_FEATURE_ID = "w00-pixel-pet";

/** Gallery / admin kill-switch ids. Round 1 features must be listed here. */
export const FEATURE_SWITCH_IDS = [
  "_template",
  "w00-pomodoro",
  "w00-pixel-pet",
  "w00-guestbook",
] as const;

/**
 * Global site-wide pixel pet (Layout). Fail closed like the museum:
 * hidden while /api/f/status is loading or failed, and when the kill switch is on.
 */
export function isGlobalPixelPetVisible(opts: {
  status: "loading" | "ok" | "error";
  offIds: readonly string[];
  labOn: boolean;
  safe: boolean;
}): boolean {
  if (opts.status !== "ok") return false;
  if (opts.offIds.includes(PIXEL_PET_FEATURE_ID)) return false;
  if (!opts.labOn || opts.safe) return false;
  return true;
}

export type FeatureSwitchId = (typeof FEATURE_SWITCH_IDS)[number];

export function isSwitchFeatureId(id: string): id is FeatureSwitchId {
  return (FEATURE_SWITCH_IDS as readonly string[]).includes(id);
}

export function featureOffKey(featureId: string): string {
  return `${FEATURE_OFF_PREFIX}${featureId}`;
}

export type FeatureRound = 1 | 2 | 3 | 4;

export function filterOffFeatures<T extends { id: string }>(items: readonly T[], offIds: readonly string[]): T[] {
  if (offIds.length === 0) return [...items];
  const blocked = new Set(offIds);
  return items.filter((item) => !blocked.has(item.id));
}
