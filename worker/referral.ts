import { eq, sql } from "drizzle-orm";
import {
  REFERRAL_CHANNELS,
  referralLabel,
  type ReferralStatsResponse,
  type VisitChannelId,
} from "../shared/referral";
import { DIRECT_DAY_CAP } from "./opsCounters";
import { addDays, kstParts } from "../shared/week";
import type { AppDb } from "./db/client";
import { getDb } from "./db/client";
import { referralVisits, settings } from "./db/schema";
import type { MakeItPlzEnv } from "./env";
import { HttpError } from "./http";

/** Per channel × KST day ceiling. Caps counter growth and abuse write inflation in one upsert. */
export const REFERRAL_DAY_CAP = 5_000;
/** Compact daily columns in admin (totals still sum every stored day). */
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
 * No IP / hash / cookie — only channel + KST day + count.
 * Daily cap is enforced inside the upsert so the counter cannot climb past REFERRAL_DAY_CAP.
 */
export async function recordReferralVisit(
  env: MakeItPlzEnv,
  channel: VisitChannelId,
  now = new Date(),
): Promise<"counted" | "skipped"> {
  try {
    const db = getDb(env.DB);
    if (await writesFrozen(db)) return "skipped";

    const dayKst = kstCalendarDay(now);
    const cap = channel === "direct" ? DIRECT_DAY_CAP : REFERRAL_DAY_CAP;
    await db
      .insert(referralVisits)
      .values({ channel, dayKst, visitCount: 1 })
      .onConflictDoUpdate({
        target: [referralVisits.channel, referralVisits.dayKst],
        set: { visitCount: sql`${referralVisits.visitCount} + 1` },
        // Skip the update (no write) once the channel-day counter is already at the cap.
        setWhere: sql`${referralVisits.visitCount} < ${cap}`,
      });
    return "counted";
  } catch {
    return "skipped";
  }
}

/**
 * Admin read. Totals cover every stored day; `days` is a compact recent window.
 * Throws on storage failure so the admin panel can show an error instead of fake zeros.
 */
export async function listReferralStats(env: MakeItPlzEnv, now = new Date()): Promise<ReferralStatsResponse> {
  const days = dayWindow(now, ADMIN_DAY_WINDOW);
  try {
    const db = getDb(env.DB);
    const rows = await db.select().from(referralVisits);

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
        let total = 0;
        for (const count of dayMap.values()) total += count;
        return {
          id: item.id,
          label: referralLabel(item.id),
          total,
          days: days.map((day) => ({ day, count: dayMap.get(day) ?? 0 })),
        };
      }),
    };
  } catch {
    throw new HttpError(503, "유입 집계를 읽지 못했어요.", "referral_unavailable");
  }
}
