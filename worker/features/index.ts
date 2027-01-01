import { Hono } from "hono";
import {
  FEATURE_GLOBAL_WRITE_DAILY_CAP,
  FEATURE_RATE_LIMITS,
} from "../../shared/featureKit";
import { kstDayStartIso } from "../../shared/week";
import { clientIp, ipHash } from "../identity";
import { HttpError, readJson, stringField, type AppEnv } from "../http";
import { consumeRateLimit } from "../rate";
import { verifyTurnstile } from "../turnstile";
import { kvGet, kvIncrement, kvPut } from "./kv";
import { isPublicFeatureApi, matchKvRule, ruleAllows } from "./manifest";
import {
  assertFeatureEnabled,
  createSettingsCache,
  listFeatureOffIds,
  type SettingsCache,
} from "./settings";

export { assertLlmAllowed } from "./llm";
export { kvGet, kvIncrement, kvPut } from "./kv";
export { listFeatureOffIds, setFeatureOff, createSettingsCache } from "./settings";
export { FEATURE_MANIFEST } from "./manifest";

function featureRateRules(now: Date) {
  return [
    { sinceIso: new Date(now.getTime() - 10 * 60 * 1000).toISOString(), max: FEATURE_RATE_LIMITS.per10Min },
    { sinceIso: kstDayStartIso(now), max: FEATURE_RATE_LIMITS.perDay },
  ];
}

function globalWriteRules(now: Date) {
  return [{ sinceIso: kstDayStartIso(now), max: FEATURE_GLOBAL_WRITE_DAILY_CAP }];
}

function cacheOf(c: { get: (key: "featureSettingsCache") => SettingsCache | undefined; set: (key: "featureSettingsCache", value: SettingsCache) => void }): SettingsCache {
  const existing = c.get("featureSettingsCache");
  if (existing) return existing;
  const created = createSettingsCache();
  c.set("featureSettingsCache", created);
  return created;
}

function requireRule(featureId: string, key: string | undefined, op: "get" | "increment" | "set") {
  if (!key || key.length > 64) throw new HttpError(400, "키를 확인해 주세요.", "invalid");
  const rule = matchKvRule(featureId, key);
  if (!rule) throw new HttpError(400, "허용되지 않은 키예요.", "kv_unknown_key");
  if (!ruleAllows(rule, op)) throw new HttpError(400, "이 키에는 그 작업을 할 수 없어요.", "kv_op_denied");
  return { key, rule };
}

const featureRoutes = new Hono<AppEnv>();

featureRoutes.use("*", async (c, next) => {
  cacheOf(c);
  await next();
});

featureRoutes.get("/status", async (c) => {
  const off = await listFeatureOffIds(c.env, cacheOf(c));
  return c.json({ off });
});

featureRoutes.use("/:feature/*", async (c, next) => {
  const featureId = c.req.param("feature");
  if (!featureId || !isPublicFeatureApi(featureId, c.env)) {
    throw new HttpError(404, "없는 기능이에요.", "not_found");
  }
  await assertFeatureEnabled(c.env, cacheOf(c), featureId);
  c.set("featureId", featureId);
  await next();
});

featureRoutes.get("/:feature/kv/:key", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const { key } = requireRule(featureId, c.req.param("key"), "get");
  const value = await kvGet(c.env.DB, featureId, key);
  return c.json({ featureId, key, value });
});

featureRoutes.put("/:feature/kv/:key", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const { key, rule } = requireRule(featureId, c.req.param("key"), "set");
  if (!rule.validate) throw new HttpError(400, "이 키에는 그 작업을 할 수 없어요.", "kv_op_denied");
  const body = await readJson(c);
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  const actor = await ipHash(c);
  // Per-feature first so a capped feature cannot burn the shared daily budget.
  await consumeRateLimit(c.env.DB, `f:${featureId}`, actor, featureRateRules(new Date()));
  await consumeRateLimit(c.env.DB, "f:global", actor, globalWriteRules(new Date()));
  if (typeof body.value !== "string") {
    throw new HttpError(400, "저장할 값을 확인해 주세요.", "invalid");
  }
  const cleaned = rule.validate(body.value);
  const saved = await kvPut(c.env.DB, featureId, key, cleaned);
  return c.json({ featureId, key, value: saved });
});

featureRoutes.post("/:feature/kv/:key/increment", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const { key } = requireRule(featureId, c.req.param("key"), "increment");
  const body = await readJson(c).catch(() => ({} as Record<string, unknown>));
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  const actor = await ipHash(c);
  // Per-feature first so a capped feature cannot burn the shared daily budget.
  await consumeRateLimit(c.env.DB, `f:${featureId}`, actor, featureRateRules(new Date()));
  await consumeRateLimit(c.env.DB, "f:global", actor, globalWriteRules(new Date()));
  if (body.delta !== undefined && body.delta !== 1) {
    throw new HttpError(400, "한 번에 1만 늘릴 수 있어요.", "invalid");
  }
  const value = await kvIncrement(c.env.DB, featureId, key);
  return c.json({ featureId, key, value });
});

export default featureRoutes;
