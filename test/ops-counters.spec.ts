import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../worker/app";
import { getDb } from "../worker/db/client";
import { referralVisits, voteFailureDays, voteFailures } from "../worker/db/schema";
import type { MakeItPlzEnv } from "../worker/env";
import { recordVoteFailure, VOTE_FAILURE_DAY_CAP } from "../worker/opsCounters";
import { prepareDb } from "../worker/services";
import { visitChannelToCount } from "../shared/referral";
import { createD1 } from "./d1";

let env: MakeItPlzEnv;
let sqlite: DatabaseSync;

const NOW = new Date("2027-02-10T03:00:00.000Z");

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  sqlite = new DatabaseSync(":memory:");
  for (const file of [
    "migrations/0001_init.sql",
    "migrations/0002_indexes.sql",
    "migrations/0003_moderation_guestbook.sql",
    "migrations/0004_referral_visits.sql",
    "migrations/0005_vote_integrity.sql",
    "migrations/0006_owner_token_pick_reason.sql",
    "migrations/0008_vote_failures.sql",
  ]) {
    sqlite.exec(readFileSync(file, "utf8"));
  }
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function call(
  path: string,
  init: RequestInit = {},
  customEnv: MakeItPlzEnv = env,
  jar: { cookie?: string } = {},
) {
  const headers = new Headers(init.headers);
  if (jar.cookie) headers.set("cookie", jar.cookie);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await app.request(`http://127.0.0.1${path}`, { ...init, headers }, customEnv);
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) {
    const match = setCookie.match(/mip_voter=[^;]+/);
    if (match) jar.cookie = match[0];
  }
  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  return { status: response.status, json };
}

async function votingProposal(): Promise<string> {
  const created = await call("/api/proposals", {
    method: "POST",
    body: JSON.stringify({ title: "집계용 제안" }),
  });
  return (created.json?.proposal as { id: string }).id;
}

describe("vote failure rows", () => {
  it("stores turnstile_required and keeps the original status", async () => {
    const id = await votingProposal();
    const secured: MakeItPlzEnv = { ...env, TURNSTILE_SECRET_KEY: "test-secret" };
    const failed = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, secured);
    expect(failed.status).toBe(400);
    expect(failed.json?.code).toBe("turnstile_required");
    const rows = await getDb(env.DB).select().from(voteFailures);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("turnstile_required");
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(["createdAt", "id", "kind"]);
  });

  it("stores turnstile_failed and keeps the original status", async () => {
    const id = await votingProposal();
    const secured: MakeItPlzEnv = { ...env, TURNSTILE_SECRET_KEY: "test-secret" };
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify({ success: false }), { status: 200 }),
    );
    const failed = await call(
      `/api/proposals/${id}/vote`,
      { method: "POST", body: JSON.stringify({ turnstileToken: "bad" }) },
      secured,
    );
    expect(failed.status).toBe(400);
    expect(failed.json?.code).toBe("turnstile_failed");
    const rows = await getDb(env.DB).select().from(voteFailures);
    expect(rows.map((row) => row.kind)).toEqual(["turnstile_failed"]);
  });

  it("stores rate_limited and keeps the original status", async () => {
    const id = await votingProposal();
    const jar: { cookie?: string } = {};
    for (let i = 0; i < 40; i += 1) {
      const voted = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, env, jar);
      expect(voted.status).toBe(200);
    }
    const limited = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, env, jar);
    expect(limited.status).toBe(429);
    expect(limited.json?.code).toBe("rate_limited");
    const rows = await getDb(env.DB).select().from(voteFailures);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("rate_limited");
  });

  it("keeps the vote response when the failure insert cannot run", async () => {
    const id = await votingProposal();
    sqlite.exec("DROP TABLE vote_failures");
    const secured: MakeItPlzEnv = { ...env, TURNSTILE_SECRET_KEY: "test-secret" };
    const failed = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, secured);
    expect(failed.status).toBe(400);
    expect(failed.json?.code).toBe("turnstile_required");
  });

  it("records through the 2000th failure and ignores the 2001st", async () => {
    for (let i = 0; i < VOTE_FAILURE_DAY_CAP; i += 1) {
      await recordVoteFailure(env, "other", NOW, () => 1);
    }
    const db = getDb(env.DB);
    expect(await db.select().from(voteFailures)).toHaveLength(VOTE_FAILURE_DAY_CAP);
    expect((await db.select().from(voteFailureDays))[0]?.n).toBe(VOTE_FAILURE_DAY_CAP);

    await recordVoteFailure(env, "other", NOW, () => 1);
    expect(await db.select().from(voteFailures)).toHaveLength(VOTE_FAILURE_DAY_CAP);
    expect((await db.select().from(voteFailureDays))[0]?.n).toBe(VOTE_FAILURE_DAY_CAP);
  });

  it("does not COUNT vote_failures while recording", async () => {
    const queries: string[] = [];
    const prepare = env.DB.prepare.bind(env.DB);
    env.DB.prepare = ((query: string) => {
      queries.push(query);
      return prepare(query);
    }) as typeof env.DB.prepare;
    await recordVoteFailure(env, "turnstile_failed", NOW, () => 1);
    expect(queries.some((query) => /\bcount\s*\(/i.test(query))).toBe(false);
    expect(queries.some((query) => query.includes("vote_failure_days"))).toBe(true);
    expect(await getDb(env.DB).select().from(voteFailures)).toHaveLength(1);
  });
});

describe("visits and events", () => {
  it("counts a missing ref as direct and a known ref on its own channel", async () => {
    expect((await call("/api/ref", { method: "POST", body: "{}" })).status).toBe(204);
    expect((await call("/api/ref", { method: "POST", body: JSON.stringify({ ref: "th" }) })).status).toBe(204);
    const rows = await getDb(env.DB).select().from(referralVisits);
    expect(rows.find((row) => row.channel === "direct")?.visitCount).toBe(1);
    expect(rows.find((row) => row.channel === "th")?.visitCount).toBe(1);
  });

  it("counts a tab once and skips admin", () => {
    expect(visitChannelToCount("/", "", false)).toBe("direct");
    expect(visitChannelToCount("/", "?ref=th", false)).toBe("th");
    expect(visitChannelToCount("/gallery", "", true)).toBeNull();
    expect(visitChannelToCount("/admin", "", false)).toBeNull();
  });

  it("rejects a content-length over 200 without reading the body", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error("body should not be read");
      },
    });
    const request = new Request("http://127.0.0.1/api/events", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "201" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    const response = await app.request(request, undefined, env);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code?: string }).code).toBe("invalid");
    expect(request.bodyUsed).toBe(false);
    expect(await getDb(env.DB).select().from(voteFailures)).toHaveLength(0);
  });

  it("rejects a large stream with no content-length and writes nothing", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("x".repeat(201)));
        controller.close();
      },
    });
    const request = new Request("http://127.0.0.1/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(request.headers.get("content-length")).toBeNull();
    const response = await app.request(request, undefined, env);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code?: string }).code).toBe("invalid");
    expect(await getDb(env.DB).select().from(voteFailures)).toHaveLength(0);
  });

  it("accepts only vote_network and rejects bad or oversized bodies", async () => {
    const ok = await call("/api/events", {
      method: "POST",
      body: JSON.stringify({ kind: "vote_network" }),
    });
    expect(ok.status).toBe(204);
    const bad = await call("/api/events", {
      method: "POST",
      body: JSON.stringify({ kind: "turnstile_failed" }),
    });
    expect(bad.status).toBe(400);
    const huge = await call("/api/events", {
      method: "POST",
      body: JSON.stringify({ kind: "vote_network", pad: "x".repeat(220) }),
    });
    expect(huge.status).toBe(400);
    const rows = await getDb(env.DB).select().from(voteFailures);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("vote_network");
  });

  it("adds seven-day ops counts to admin overview and not to home", async () => {
    await call("/api/ref", { method: "POST", body: "{}" });
    await call("/api/events", { method: "POST", body: JSON.stringify({ kind: "vote_network" }) });
    const overview = await call("/api/admin/overview");
    expect(overview.status).toBe(200);
    const ops = overview.json?.ops as {
      days: string[];
      visits: { id: string; days: { day: string; count: number }[] }[];
      voteFailures: { kinds: { kind: string; count: number }[]; recent: { kind: string; createdAt: string }[] };
    };
    expect(ops.days).toHaveLength(7);
    expect(ops.visits.find((item) => item.id === "direct")?.days[0]?.count).toBe(1);
    expect(ops.voteFailures.kinds).toEqual([{ kind: "vote_network", count: 1 }]);
    expect(ops.voteFailures.recent[0]?.kind).toBe("vote_network");
    expect(JSON.stringify(ops)).not.toMatch(/ip|hash|userAgent|cookie/i);

    const home = await call("/api/home");
    expect(home.json).not.toHaveProperty("ops");
    expect(home.json).not.toHaveProperty("voteFailures");
  });

  it("still reports visits when the vote_failures table is missing", async () => {
    await call("/api/ref", { method: "POST", body: "{}" });
    sqlite.exec("DROP TABLE vote_failures");
    const overview = await call("/api/admin/overview");
    expect(overview.status).toBe(200);
    const ops = overview.json?.ops as {
      visits: { id: string; days: { day: string; count: number }[] }[];
      voteFailures: { kinds: unknown[]; recent: unknown[] };
    };
    expect(ops.visits.find((item) => item.id === "direct")?.days[0]?.count).toBe(1);
    expect(ops.voteFailures.kinds).toEqual([]);
    expect(ops.voteFailures.recent).toEqual([]);
  });
});
