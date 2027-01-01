import { LLM_DAILY_CALL_CAP } from "../../shared/featureKit";
import { kstDayStartIso } from "../../shared/week";
import type { MakeItPlzEnv } from "../env";
import { HttpError } from "../http";
import { consumeRateLimit } from "../rate";
import {
  assertFeatureEnabled,
  createSettingsCache,
  isLlmGloballyOff,
  readLlmMonthlyBudget,
  type SettingsCache,
} from "./settings";

/**
 * Guard for round-4 LLM calls.
 * Refuses unless monthly budget setting is > 0 (default blocked),
 * global llm_off is off, feature kill switch is off, and daily cap remains.
 * API keys must come from Cloudflare secrets (e.g. env.LLM_API_KEY) — never from client input.
 */
export async function assertLlmAllowed(
  env: MakeItPlzEnv & { LLM_API_KEY?: string },
  featureId: string,
  actorHash: string,
  cache: SettingsCache = createSettingsCache(),
): Promise<void> {
  await assertFeatureEnabled(env, cache, featureId);

  if (await isLlmGloballyOff(env, cache)) {
    throw new HttpError(403, "LLM 기능이 꺼져 있어요.", "llm_off");
  }

  const budget = await readLlmMonthlyBudget(env, cache);
  if (!(budget > 0)) {
    throw new HttpError(403, "LLM 월 예산이 없어 호출할 수 없어요.", "llm_budget");
  }

  const key = env.LLM_API_KEY?.trim() ?? "";
  if (!key) {
    throw new HttpError(503, "LLM 키가 설정되지 않았어요.", "llm_unconfigured");
  }

  const now = new Date();
  await consumeRateLimit(env.DB, `llm:${featureId}`, actorHash, [
    { sinceIso: kstDayStartIso(now), max: LLM_DAILY_CALL_CAP },
  ]);
}
