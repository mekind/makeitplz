import { and, count, eq, gte, sql } from "drizzle-orm";
import {
  REFERRAL_CHANNELS,
  referralLabel,
  type ReferralChannelId,
  type ReferralStatsResponse,
} from "../shared/referral";
import { addDays, kstDayStartIso, kstParts } from "../shared/week";
import type { AppDb } from "./db/client";
import { getDb } from "./db/client";
import { rateLimits, referralVisits, settings } from "./db/schema";
import type { MakeItPlzEnv } from "./env";

/** Soft cap per IP-hash / KST day. Excess hits return ok without writing visit rows. */
const REF_PER_DAY = 40;
const ADMIN_DAY_WINDOW = 14;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** KST calendar day as YYYY-MM-DD (stored in referral_visits.day_kst). */
export function kstCalendarDay(now = new Date()): string {
  const parts = kstParts(now);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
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

async function writesFrozen(db: AppDb): Promise<boolean> {
  const rows = await db.select().from(settings).where(eq(settings.key, "writes_frozen")).limit(1);
  return rows[0]?.value === "1";
}

/**
 * Increment aggregate visit count for a known channel.
 * Never throws to the caller path — returns whether a row was updated.
 * Does not store IP/UA/cookie in referral_visits (only channel + KST day + count).
 * Soft rate uses existing rate_limits with a hashed actor (same pattern as votes).
 */
export async function recordReferralVisit(
  env: MakeItPlzEnv,
  channel: ReferralChannelId,
  actorHash: string,
  now = new Date(),
): Promise<"counted" | "skipped"> {
  try {
    const db = getDb(env.DB);
    if (await writesFrozen(db)) return "skipped";

    const dayStart = kstDayStartIso(now);
    const recent = await db
      .select({ n: count() })
      .from(rateLimits)
      .where(and(eq(rateLimits.action, "ref"), eq(rateLimits.actorHash, actorHash), gte(rateLimits.createdAt, dayStart)));
    if (Number(recent[0]?.n ?? 0) >= REF_PER_DAY) return "skipped";

    const dayKst = kstCalendarDay(now);
    await db.batch([
      db.insert(rateLimits).values({
        action: "ref",
        actorHash,
        createdAt: now.toISOString(),
      }),
      db
        .insert(referralVisits)
        .values({ channel, dayKst, visitCount: 1 })
        .onConflictDoUpdate({
          target: [referralVisits.channel, referralVisits.dayKst],
          set: { visitCount: sql`${referralVisits.visitCount} + 1` },
        }),
    ]);
    return "counted";
  } catch {
    return "skipped";
  }
}

/** Admin read. Empty/zeroed shape on any failure so /admin still loads. */
export async function listReferralStats(env: MakeItPlzEnv, now = new Date()): Promise<ReferralStatsResponse> {
  const days = dayWindow(now, ADMIN_DAY_WINDOW);
  const empty: ReferralStatsResponse = {
    days,
    channels: REFERRAL_CHANNELS.map((item) => ({
      id: item.id,
      label: item.label,
      total: 0,
      days: days.map((day) => ({ day, count: 0 })),
    })),
  };

  try {
    const db = getDb(env.DB);
    const oldest = days[days.length - 1] ?? kstCalendarDay(now);
    const rows = await db
      .select()
      .from(referralVisits)
      .where(gte(referralVisits.dayKst, oldest));

    const byChannel = new Map<string, Map<string, number>>();
    for (const row of rows) {
      let dayMap = byChannel.get(row.channel);
      if (!dayMap) {
        dayMap = new Map();
        byChannel.set(row.channel, dayMap);
      }
      dayMap.set(row.dayKst, row.visitCount);
    }

    return {
      days,
      channels: REFERRAL_CHANNELS.map((item) => {
        const dayMap = byChannel.get(item.id) ?? new Map<string, number>();
        const dayCounts = days.map((day) => ({ day, count: dayMap.get(day) ?? 0 }));
        const total = dayCounts.reduce((sum, entry) => sum + entry.count, 0);
        return {
          id: item.id,
          label: referralLabel(item.id),
          total,
          days: dayCounts,
        };
      }),
    };
  } catch {
    return empty;
  }
}
