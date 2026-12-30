import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { parseReferralChannel } from "../shared/referral";
import app from "../worker/app";
import { getDb } from "../worker/db/client";
import { rateLimits, referralVisits } from "../worker/db/schema";
import type { MakeItPlzEnv } from "../worker/env";
import { kstCalendarDay } from "../worker/referral";
import { prepareDb } from "../worker/services";
import { createD1 } from "./d1";

let env: MakeItPlzEnv;
let sqlite: DatabaseSync;

beforeEach(async () => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_init.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0003_moderation_guestbook.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0004_referral_visits.sql", "utf8"));
  sqlite.exec(`INSERT INTO settings ("key", value) VALUES
    ('writes_frozen', '0'),
    ('require_approval', '0'),
    ('candidates_seeded', '1');`);
  env = {
    DB: createD1(sqlite),
    ENVIRONMENT: "development",
    ADMIN_DEV_BYPASS: "1",
    IP_HASH_SALT: "test-salt",
  };
  await prepareDb(env);
});

async function call(path: string, init: RequestInit = {}, customEnv: MakeItPlzEnv = env) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await app.request(`http://127.0.0.1${path}`, { ...init, headers }, customEnv);
  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  return { status: response.status, json };
}

describe("parseReferralChannel", () => {
  it("accepts only the known launch tags", () => {
    expect(parseReferralChannel("x")).toBe("x");
    expect(parseReferralChannel("TH")).toBe("th");
    expect(parseReferralChannel(" gn ")).toBe("gn");
    expect(parseReferralChannel("twitter")).toBeNull();
    expect(parseReferralChannel("")).toBeNull();
    expect(parseReferralChannel(null)).toBeNull();
  });
});

describe("POST /api/ref", () => {
  it("counts known channels and ignores unknown tags", async () => {
    const today = kstCalendarDay();
    const counted = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "x" }),
      headers: { "CF-Connecting-IP": "198.51.100.10" },
    });
    expect(counted.status).toBe(204);

    const again = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "x" }),
      headers: { "CF-Connecting-IP": "198.51.100.11" },
    });
    expect(again.status).toBe(204);

    const ignored = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "spam" }),
      headers: { "CF-Connecting-IP": "198.51.100.12" },
    });
    expect(ignored.status).toBe(204);

    const rows = await getDb(env.DB).select().from(referralVisits).where(eq(referralVisits.channel, "x"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.dayKst).toBe(today);
    expect(rows[0]?.visitCount).toBe(2);

    const spam = await getDb(env.DB).select().from(referralVisits).where(eq(referralVisits.channel, "spam"));
    expect(spam).toHaveLength(0);
  });

  it("skips counting when writes are frozen but still returns 204", async () => {
    await call("/api/admin/settings", {
      method: "POST",
      body: JSON.stringify({ writesFrozen: true }),
    });
    const ping = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "gn" }),
    });
    expect(ping.status).toBe(204);
    const rows = await getDb(env.DB).select().from(referralVisits);
    expect(rows).toHaveLength(0);
  });

  it("soft-caps repeats from one IP without erroring", async () => {
    for (let index = 0; index < 40; index += 1) {
      const response = await call("/api/ref", {
        method: "POST",
        body: JSON.stringify({ ref: "th" }),
        headers: { "CF-Connecting-IP": "203.0.113.50" },
      });
      expect(response.status).toBe(204);
    }
    const extra = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "th" }),
      headers: { "CF-Connecting-IP": "203.0.113.50" },
    });
    expect(extra.status).toBe(204);

    const rows = await getDb(env.DB).select().from(referralVisits).where(eq(referralVisits.channel, "th"));
    expect(rows[0]?.visitCount).toBe(40);

    const rateRows = await getDb(env.DB)
      .select()
      .from(rateLimits)
      .where(and(eq(rateLimits.action, "ref")));
    expect(rateRows).toHaveLength(40);
  });

  it("returns 204 when the referral table is missing", async () => {
    sqlite.exec("DROP TABLE referral_visits");
    const response = await call("/api/ref", {
      method: "POST",
      body: JSON.stringify({ ref: "dq" }),
    });
    expect(response.status).toBe(204);
  });
});

describe("GET /api/admin/referrals", () => {
  it("returns channel totals without changing overview shape", async () => {
    await call("/api/ref", { method: "POST", body: JSON.stringify({ ref: "cl" }) });
    await call("/api/ref", { method: "POST", body: JSON.stringify({ ref: "dc" }), headers: { "CF-Connecting-IP": "198.51.100.99" } });

    const overview = await call("/api/admin/overview");
    expect(overview.status).toBe(200);
    expect(overview.json).toMatchObject({
      settings: expect.any(Object),
      proposals: expect.any(Array),
      guestbook: expect.any(Array),
      audit: expect.any(Array),
    });
    expect(overview.json).not.toHaveProperty("referrals");
    expect(overview.json).not.toHaveProperty("channels");

    const stats = await call("/api/admin/referrals");
    expect(stats.status).toBe(200);
    const channels = stats.json?.channels as { id: string; total: number }[];
    expect(channels.map((item) => item.id)).toEqual(["x", "th", "dq", "dc", "cl", "gn"]);
    expect(channels.find((item) => item.id === "cl")?.total).toBe(1);
    expect(channels.find((item) => item.id === "dc")?.total).toBe(1);
    expect(channels.find((item) => item.id === "x")?.total).toBe(0);
  });

  it("still loads empty stats when the table is missing", async () => {
    sqlite.exec("DROP TABLE referral_visits");
    const stats = await call("/api/admin/referrals");
    expect(stats.status).toBe(200);
    const channels = stats.json?.channels as { total: number }[];
    expect(channels.every((item) => item.total === 0)).toBe(true);
  });
});
