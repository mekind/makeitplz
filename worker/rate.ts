import type { D1Database } from "@cloudflare/workers-types";
import { HttpError } from "./http";

/**
 * Atomically record one rate-limit hit if every window still has room.
 * Uses a single conditional INSERT so parallel requests cannot all pass a
 * check-then-insert race.
 */
export async function consumeRateLimit(
  d1: D1Database,
  action: string,
  actorHash: string,
  rules: { sinceIso: string; max: number }[],
): Promise<void> {
  if (rules.length === 0) return;
  const createdAt = new Date().toISOString();
  const predicates = rules
    .map(
      () =>
        "(SELECT count(*) FROM rate_limits WHERE action = ? AND actor_hash = ? AND created_at >= ?) < ?",
    )
    .join(" AND ");
  const statement = `INSERT INTO rate_limits (action, actor_hash, created_at) SELECT ?, ?, ? WHERE ${predicates}`;
  const binds: (string | number)[] = [action, actorHash, createdAt];
  for (const rule of rules) {
    binds.push(action, actorHash, rule.sinceIso, rule.max);
  }
  const result = await d1.prepare(statement).bind(...binds).run();
  if (!result.meta.changes) {
    throw new HttpError(429, "조금만 쉬었다가 다시 시도해 주세요.", "rate_limited");
  }
}
