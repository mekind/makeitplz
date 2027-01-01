import { eq, like } from "drizzle-orm";
import {
  FEATURE_OFF_PREFIX,
  featureOffKey,
  LLM_MONTHLY_BUDGET_KEY,
  LLM_OFF_KEY,
} from "../../shared/featureKit";
import { getDb } from "../db/client";
import { adminAudit, settings } from "../db/schema";
import type { MakeItPlzEnv } from "../env";
import { HttpError } from "../http";

export type SettingsCache = Map<string, string | null>;

export function createSettingsCache(): SettingsCache {
  return new Map();
}

export async function readSettingCached(
  env: MakeItPlzEnv,
  cache: SettingsCache,
  key: string,
): Promise<string | null> {
  if (cache.has(key)) return cache.get(key) ?? null;
  const db = getDb(env.DB);
  const rows = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  const value = rows[0]?.value ?? null;
  cache.set(key, value);
  return value;
}

export async function writeSetting(env: MakeItPlzEnv, key: string, value: string): Promise<void> {
  const db = getDb(env.DB);
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({
    target: settings.key,
    set: { value },
  });
}

export async function assertFeatureEnabled(
  env: MakeItPlzEnv,
  cache: SettingsCache,
  featureId: string,
): Promise<void> {
  const off = await readSettingCached(env, cache, featureOffKey(featureId));
  if (off === "1") {
    throw new HttpError(410, "이 기능은 잠시 쉬고 있어요.", "feature_off");
  }
}

export async function listFeatureOffIds(env: MakeItPlzEnv, cache?: SettingsCache): Promise<string[]> {
  const local = cache ?? createSettingsCache();
  const db = getDb(env.DB);
  const rows = await db.select().from(settings).where(like(settings.key, `${FEATURE_OFF_PREFIX}%`));
  const off: string[] = [];
  for (const row of rows) {
    local.set(row.key, row.value);
    if (row.value === "1" && row.key.startsWith(FEATURE_OFF_PREFIX)) {
      off.push(row.key.slice(FEATURE_OFF_PREFIX.length));
    }
  }
  return off;
}

export async function setFeatureOff(env: MakeItPlzEnv, featureId: string, off: boolean): Promise<void> {
  const db = getDb(env.DB);
  const key = featureOffKey(featureId);
  const value = off ? "1" : "0";
  // Setting + audit must commit together so the toggle and log cannot diverge.
  await db.batch([
    db.insert(settings).values({ key, value }).onConflictDoUpdate({
      target: settings.key,
      set: { value },
    }),
    db.insert(adminAudit).values({
      action: "feature_off",
      targetId: featureId,
      detail: off ? "off" : "on",
      createdAt: new Date().toISOString(),
    }),
  ]);
}

export async function readLlmMonthlyBudget(env: MakeItPlzEnv, cache: SettingsCache): Promise<number> {
  const raw = await readSettingCached(env, cache, LLM_MONTHLY_BUDGET_KEY);
  const n = Number(raw ?? "0");
  return Number.isFinite(n) ? n : 0;
}

export async function isLlmGloballyOff(env: MakeItPlzEnv, cache: SettingsCache): Promise<boolean> {
  return (await readSettingCached(env, cache, LLM_OFF_KEY)) === "1";
}
