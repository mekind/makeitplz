import { LLM_ACTOR_DAILY_CALL_CAP, LLM_DAILY_CALL_CAP } from "../../shared/featureKit";
import { kstDayStartIso, kstParts } from "../../shared/week";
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

function missingSpendTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table:\s*llm_spend/i.test(message);
}

async function bumpSpend(d1: D1Database, bucket: string, max: number): Promise<void> {
  const updatedAt = new Date().toISOString();
  try {
    const result = await d1
      .prepare(
        `INSERT INTO llm_spend (bucket, call_count, updated_at)
         SELECT ?, 1, ?
         WHERE COALESCE((SELECT call_count FROM llm_spend WHERE bucket = ?), 0) < ?
         ON CONFLICT(bucket) DO UPDATE SET
           call_count = call_count + 1,
           updated_at = excluded.updated_at
         WHERE llm_spend.call_count < ?`,
      )
      .bind(bucket, updatedAt, bucket, max, max)
      .run();
    if (!result.meta.changes) {
      throw new HttpError(429, "LLM 호출 한도를 넘었어요.", "llm_cap");
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (missingSpendTable(error)) {
      throw new HttpError(503, "LLM 사용량 기록이 아직 준비되지 않았어요.", "llm_unavailable");
    }
    throw error;
  }
}

async function refundSpend(d1: D1Database, bucket: string): Promise<void> {
  await d1
    .prepare(
      `UPDATE llm_spend SET call_count = CASE WHEN call_count > 0 THEN call_count - 1 ELSE 0 END
       WHERE bucket = ?`,
    )
    .bind(bucket)
    .run();
}

/**
 * Guard for round-4 LLM calls.
 * Budget 0 stays blocked. Daily caps are global and per actor.
 * Monthly spend is counted in D1 `llm_spend` and compared to the budget.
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
  const parts = kstParts(now);
  const dayBucket = `day:${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const monthBucket = `month:${parts.year}-${String(parts.month).padStart(2, "0")}`;

  await consumeRateLimit(env.DB, "llm:actor", actorHash, [
    { sinceIso: kstDayStartIso(now), max: LLM_ACTOR_DAILY_CALL_CAP },
  ]);

  await bumpSpend(env.DB, dayBucket, LLM_DAILY_CALL_CAP);
  try {
    await bumpSpend(env.DB, monthBucket, Math.floor(budget));
  } catch (error) {
    await refundSpend(env.DB, dayBucket);
    throw error;
  }
}
