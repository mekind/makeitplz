import { Hono } from "hono";
import { FEATURE_RATE_LIMITS, isAllowedFeatureId } from "../../shared/featureKit";
import { kstDayStartIso } from "../../shared/week";
import { clientIp, ipHash } from "../identity";
import { HttpError, readJson, stringField, type AppEnv } from "../http";
import { consumeRateLimit } from "../rate";
import { verifyTurnstile } from "../turnstile";
import { kvGet, kvIncrement, kvPut } from "./kv";
import {
  assertFeatureEnabled,
  createSettingsCache,
  listFeatureOffIds,
  type SettingsCache,
} from "./settings";

export { assertLlmAllowed } from "./llm";
export { kvGet, kvIncrement, kvPut } from "./kv";
export { listFeatureOffIds, setFeatureOff, createSettingsCache } from "./settings";

function featureRateRules(now: Date) {
  return [
    { sinceIso: new Date(now.getTime() - 10 * 60 * 1000).toISOString(), max: FEATURE_RATE_LIMITS.per10Min },
    { sinceIso: kstDayStartIso(now), max: FEATURE_RATE_LIMITS.perDay },
  ];
}

function cacheOf(c: { get: (key: "featureSettingsCache") => SettingsCache | undefined; set: (key: "featureSettingsCache", value: SettingsCache) => void }): SettingsCache {
  const existing = c.get("featureSettingsCache");
  if (existing) return existing;
  const created = createSettingsCache();
  c.set("featureSettingsCache", created);
  return created;
}

/**
 * Weekly feature sub-app.
 * Mount once: `app.route("/api/f", featureRoutes)`.
 * Public status: GET /api/f/status
 * Per-feature: /api/f/:feature/kv/...
 */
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
  if (!featureId || !isAllowedFeatureId(featureId)) {
    throw new HttpError(404, "없는 기능이에요.", "not_found");
  }
  await assertFeatureEnabled(c.env, cacheOf(c), featureId);
  c.set("featureId", featureId);
  await next();
});

featureRoutes.get("/:feature/kv/:key", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const key = c.req.param("key");
  if (!key || key.length > 64) throw new HttpError(400, "키를 확인해 주세요.", "invalid");
  const value = await kvGet(c.env.DB, featureId, key);
  return c.json({ featureId, key, value });
});

featureRoutes.put("/:feature/kv/:key", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const key = c.req.param("key");
  if (!key || key.length > 64) throw new HttpError(400, "키를 확인해 주세요.", "invalid");
  const body = await readJson(c);
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  await consumeRateLimit(c.env.DB, `f:${featureId}`, await ipHash(c), featureRateRules(new Date()));
  const value = stringField(body, "value");
  const saved = await kvPut(c.env.DB, featureId, key, value);
  return c.json({ featureId, key, value: saved });
});

featureRoutes.post("/:feature/kv/:key/increment", async (c) => {
  const featureId = c.get("featureId");
  if (!featureId) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const key = c.req.param("key");
  if (!key || key.length > 64) throw new HttpError(400, "키를 확인해 주세요.", "invalid");
  const body = await readJson(c).catch(() => ({} as Record<string, unknown>));
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  await consumeRateLimit(c.env.DB, `f:${featureId}`, await ipHash(c), featureRateRules(new Date()));
  const rawDelta = body.delta;
  const delta = typeof rawDelta === "number" ? rawDelta : 1;
  const value = await kvIncrement(c.env.DB, featureId, key, delta);
  return c.json({ featureId, key, value });
});

export default featureRoutes;
