import { and, count, eq, gte } from "drizzle-orm";
import type { AppDb } from "./db/client";
import { rateLimits } from "./db/schema";
import { HttpError } from "./http";

export async function consumeRateLimit(
  db: AppDb,
  action: string,
  actorHash: string,
  rules: { sinceIso: string; max: number }[],
): Promise<void> {
  for (const rule of rules) {
    const rows = await db
      .select({ n: count() })
      .from(rateLimits)
      .where(and(eq(rateLimits.action, action), eq(rateLimits.actorHash, actorHash), gte(rateLimits.createdAt, rule.sinceIso)));
    if (Number(rows[0]?.n ?? 0) >= rule.max) {
      throw new HttpError(429, "조금만 쉬었다가 다시 시도해 주세요.", "rate_limited");
    }
  }
  await db.insert(rateLimits).values({
    action,
    actorHash,
    createdAt: new Date().toISOString(),
  });
}
