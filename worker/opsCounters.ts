import { desc, gte, lt } from "drizzle-orm";
import { REFERRAL_CHANNELS } from "../shared/referral";
import { addDays, kstDayStartIso, kstParts } from "../shared/week";
import { getDb } from "./db/client";
import { referralVisits, voteFailureDays, voteFailures } from "./db/schema";
import type { MakeItPlzEnv } from "./env";

/** Hard ceiling for vote_failures rows in one KST day. */
export const VOTE_FAILURE_DAY_CAP = 2_000;
/** Direct visits can exceed launch-channel traffic; known ?ref= channels keep REFERRAL_DAY_CAP. */
export const DIRECT_DAY_CAP = 50_000;
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const CLEANUP_CHANCE = 0.01;
const ADMIN_DAY_WINDOW = 7;
const RECENT_FAILURES = 20;

const STORED_KINDS = new Set([
  "turnstile_required",
  "turnstile_failed",
  "turnstile_unavailable",
  "turnstile_unconfigured",
  "rate_limited",
  "vote_closed",
  "prelaunch_vote",
  "wrong_week",
  "not_voting",
  "vote_network",
  "other",
]);

export function voteFailureKind(code: string): string {
  return STORED_KINDS.has(code) ? code : "other";
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function dayWindow(now: Date, length: number): string[] {
  const parts = kstParts(now);
  const days: string[] = [];
  for (let offset = 0; offset < length; offset += 1) {
    const day = addDays(parts.year, parts.month, parts.day, -offset);
    days.push(`${day.year}-${pad(day.month)}-${pad(day.day)}`);
  }
  return days;
}

function kstDay(now: Date): string {
  const parts = kstParts(now);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

const CLAIM_DAY = `INSERT INTO vote_failure_days (day_kst, n) VALUES (?, 1)
ON CONFLICT(day_kst) DO UPDATE SET n = n + 1
WHERE n < ?
RETURNING n`;

async function purgeExpired(env: MakeItPlzEnv, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
  const dayCutoff = kstDay(new Date(now.getTime() - RETENTION_MS));
  const db = getDb(env.DB);
  await db.delete(voteFailures).where(lt(voteFailures.createdAt, cutoff));
  await db.delete(voteFailureDays).where(lt(voteFailureDays.dayKst, dayCutoff));
}

/**
 * Append one failure kind. Swallows every storage error.
 * The daily cap is one row in vote_failure_days, so a full day stays a constant read and write.
 * Occasionally drops rows older than 90 days through the created_at index.
 */
export async function recordVoteFailure(
  env: MakeItPlzEnv,
  kind: string,
  now = new Date(),
  random: () => number = Math.random,
): Promise<void> {
  try {
    if (random() < CLEANUP_CHANCE) {
      await purgeExpired(env, now);
    }
    const claimed = await env.DB.prepare(CLAIM_DAY).bind(kstDay(now), VOTE_FAILURE_DAY_CAP).all<{ n: number }>();
    if (!claimed.results.length) return;
    await env.DB.prepare("INSERT INTO vote_failures (kind, created_at) VALUES (?, ?)").bind(
      voteFailureKind(kind),
      now.toISOString(),
    ).run();
  } catch {
    // Recording must never change the vote response.
  }
}

export interface OpsVisitChannel {
  id: string;
  days: { day: string; count: number }[];
}

export interface OpsCounters {
  days: string[];
  visits: OpsVisitChannel[];
  voteFailures: {
    kinds: { kind: string; count: number }[];
    recent: { kind: string; createdAt: string }[];
  };
}

const VISIT_CHANNELS = [...REFERRAL_CHANNELS.map((item) => item.id), "direct"];

/** Admin-only snapshot. Missing tables become empty counts so overview still opens. */
export async function listOpsCounters(env: MakeItPlzEnv, now = new Date()): Promise<OpsCounters> {
  const days = dayWindow(now, ADMIN_DAY_WINDOW);
  const empty: OpsCounters = {
    days,
    visits: VISIT_CHANNELS.map((id) => ({ id, days: days.map((day) => ({ day, count: 0 })) })),
    voteFailures: { kinds: [], recent: [] },
  };
  const db = getDb(env.DB);
  let visits = empty.visits;
  try {
    const visitRows = await db.select().from(referralVisits);
    const byChannel = new Map<string, Map<string, number>>();
    for (const row of visitRows) {
      let dayMap = byChannel.get(row.channel);
      if (!dayMap) {
        dayMap = new Map();
        byChannel.set(row.channel, dayMap);
      }
      dayMap.set(row.dayKst, row.visitCount);
    }
    visits = VISIT_CHANNELS.map((id) => {
      const dayMap = byChannel.get(id) ?? new Map<string, number>();
      return { id, days: days.map((day) => ({ day, count: dayMap.get(day) ?? 0 })) };
    });
  } catch {
    visits = empty.visits;
  }

  let failures = empty.voteFailures;
  try {
    const start = kstDayStartIso(new Date(new Date(kstDayStartIso(now)).getTime() - 6 * 24 * 60 * 60 * 1000));
    const failureRows = await db
      .select()
      .from(voteFailures)
      .where(gte(voteFailures.createdAt, start))
      .orderBy(desc(voteFailures.createdAt));
    const kindCounts = new Map<string, number>();
    for (const row of failureRows) {
      kindCounts.set(row.kind, (kindCounts.get(row.kind) ?? 0) + 1);
    }
    const recent = await db
      .select({ kind: voteFailures.kind, createdAt: voteFailures.createdAt })
      .from(voteFailures)
      .orderBy(desc(voteFailures.id))
      .limit(RECENT_FAILURES);
    failures = {
      kinds: [...kindCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([kind, n]) => ({ kind, count: n })),
      recent,
    };
  } catch {
    failures = empty.voteFailures;
  }

  return { days, visits, voteFailures: failures };
}
