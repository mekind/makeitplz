import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../worker/app";
import { getDb } from "../worker/db/client";
import { proposals, weeks } from "../worker/db/schema";
import type { MakeItPlzEnv } from "../worker/env";
import { shareDescription } from "../shared/copy";
import { consumeRateLimit } from "../worker/rate";
import {
  approveProposal,
  createProposal,
  listHome,
  prepareDb,
  resolveOperatorMade,
  resolvePlazaBuildPhase,
  restoreProposal,
  selectRolloverDecision,
  toggleVote,
  VOTES_PER_IP_PER_PROPOSAL,
} from "../worker/services";
import { currentWeek, preLaunchVoteMessage, SCHEDULE, submissionWeek } from "../shared/week";
import { createD1 } from "./d1";

interface Jar {
  cookie?: string;
}

let env: MakeItPlzEnv;

/** Default suite clock: after launchPlazaAt, during an open launch round. */
const POST_LAUNCH_NOW = new Date("2027-02-10T03:00:00.000Z");

beforeEach(async () => {
  vi.useFakeTimers({ now: POST_LAUNCH_NOW, toFake: ["Date"] });
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_init.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0003_moderation_guestbook.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0005_vote_integrity.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0006_owner_token_pick_reason.sql", "utf8"));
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
});

async function call(path: string, init: RequestInit = {}, jar: Jar = {}, customEnv: MakeItPlzEnv = env) {
  const headers = new Headers(init.headers);
  if (jar.cookie) headers.set("cookie", jar.cookie);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const url = path.startsWith("http") ? path : `http://127.0.0.1${path}`;
  const response = await app.request(url, { ...init, headers }, customEnv);
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) {
    const match = setCookie.match(/mip_voter=[^;]+/);
    if (match) jar.cookie = match[0];
  }
  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, any>) : null;
  return { status: response.status, json };
}

describe("proposals, votes, moderation, guestbook", () => {
  it("creates a proposal and lists it on the plaza", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "점심 메뉴 룰렛", detail: "오늘 점심 고르기", proposerName: "테스터" }),
    });
    expect(created.status).toBe(201);
    expect(created.json?.proposal.title).toBe("점심 메뉴 룰렛");
    expect(created.json?.proposal.status).toBe("voting");

    const home = await call("/api/home");
    expect(home.status).toBe(200);
    expect(home.json?.proposals.some((item: { title: string }) => item.title === "점심 메뉴 룰렛")).toBe(true);
  });

  it("rejects links and a second proposal inside ten minutes", async () => {
    const blocked = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "보러 가세요 https://example.com" }),
    });
    expect(blocked.status).toBe(400);
    expect(blocked.json?.code).toBe("url_blocked");

    const first = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "첫 제안입니다" }),
    });
    expect(first.status).toBe(201);
    const second = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "둘째 제안입니다" }),
    });
    expect(second.status).toBe(429);
    expect(second.json?.code).toBe("rate_limited");
  });

  it("toggles a vote without counting the same person twice", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "무한 뽁뽁이" }),
    });
    const id = created.json?.proposal.id as string;
    const jar: Jar = {};
    const first = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, jar);
    expect(first.json).toMatchObject({ voted: true, voteCount: 1 });
    const second = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, jar);
    expect(second.json).toMatchObject({ voted: false, voteCount: 0 });
    const third = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, jar);
    expect(third.json).toMatchObject({ voted: true, voteCount: 1 });

    const other: Jar = {};
    const otherVote = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, other);
    expect(otherVote.json).toMatchObject({ voted: true, voteCount: 2 });
  });

  it("requires a reason to mark 구현 불가 and then blocks votes", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "유료 API 대시보드" }),
    });
    const id = created.json?.proposal.id as string;
    const missing = await call(`/api/admin/proposals/${id}/impossible`, { method: "POST", body: "{}" });
    expect(missing.status).toBe(400);
    expect(missing.json?.code).toBe("reason_required");

    const marked = await call(`/api/admin/proposals/${id}/impossible`, {
      method: "POST",
      body: JSON.stringify({ reason: "paid", comment: "유료 API라 이번 주엔 어려워요" }),
    });
    expect(marked.status).toBe(200);
    expect(marked.json?.proposal.status).toBe("impossible");
    expect(marked.json?.proposal.impossibleReason).toBe("paid");

    const home = await call("/api/home");
    expect(home.json?.proposals.some((item: { id: string }) => item.id === id)).toBe(false);
    expect(home.json?.excluded.some((item: { id: string }) => item.id === id)).toBe(true);

    const vote = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, {});
    expect(vote.status).toBe(409);
  });

  it("posts and lists a one-line guestbook entry", async () => {
    const tooLong = await call("/api/guestbook", {
      method: "POST",
      body: JSON.stringify({ message: "가".repeat(41) }),
    });
    expect(tooLong.status).toBe(400);
    const linked = await call("/api/guestbook", {
      method: "POST",
      body: JSON.stringify({ nickname: "손님", message: "see example.com please" }),
    });
    expect(linked.status).toBe(400);
    expect(linked.json?.code).toBe("url_blocked");

    const posted = await call("/api/guestbook", {
      method: "POST",
      body: JSON.stringify({ nickname: "손님", message: "일요일에 봐요" }),
    });
    expect(posted.status).toBe(201);
    const list = await call("/api/guestbook");
    expect(list.json?.entries.some((entry: { message: string }) => entry.message === "일요일에 봐요")).toBe(true);

    const id = posted.json?.entry.id as string;
    const hidden = await call(`/api/admin/guestbook/${id}`, {
      method: "POST",
      body: JSON.stringify({ hidden: true }),
    });
    expect(hidden.status).toBe(200);
    const after = await call("/api/guestbook");
    expect(after.json?.entries.some((entry: { id: string }) => entry.id === id)).toBe(false);
  });

  it("rejects spoofed Access headers and accepts ADMIN_TOKEN", async () => {
    const prod: MakeItPlzEnv = {
      ...env,
      ENVIRONMENT: "production",
      ADMIN_DEV_BYPASS: "1",
      ADMIN_TOKEN: "correct-admin-token",
      IP_HASH_SALT: "prod-salt",
      TURNSTILE_SECRET_KEY: "test-secret",
    };
    const denied = await call("http://makeitplz.pages.dev/api/admin/overview", {}, {}, prod);
    expect(denied.status).toBe(401);

    const spoofed = await call(
      "http://makeitplz.pages.dev/api/admin/overview",
      {
        headers: {
          "Cf-Access-Authenticated-User-Email": "dev@makeitplz.dev",
          "Cf-Access-Jwt-Assertion": "test-jwt",
        },
      },
      {},
      prod,
    );
    expect(spoofed.status).toBe(401);

    const wrong = await call(
      "http://makeitplz.pages.dev/api/admin/overview",
      { headers: { Authorization: "Bearer wrong-token" } },
      {},
      prod,
    );
    expect(wrong.status).toBe(401);

    const allowed = await call(
      "http://makeitplz.pages.dev/api/admin/overview",
      { headers: { Authorization: "Bearer correct-admin-token" } },
      {},
      prod,
    );
    expect(allowed.status).toBe(200);

    const custom = await call(
      "http://makeitplz.pages.dev/api/admin/overview",
      { headers: { "X-Admin-Token": "correct-admin-token" } },
      {},
      prod,
    );
    expect(custom.status).toBe(200);
  });

  it("does not honor ADMIN_DEV_BYPASS unless ENVIRONMENT is development", async () => {
    const unset: MakeItPlzEnv = { ...env, ENVIRONMENT: undefined, ADMIN_DEV_BYPASS: "1" };
    const denied = await call("/api/admin/overview", {}, {}, unset);
    expect(denied.status).toBe(401);
  });

  it("freezes public writes from the admin switch", async () => {
    const frozen = await call("/api/admin/settings", {
      method: "POST",
      body: JSON.stringify({ writesFrozen: true }),
    });
    expect(frozen.status).toBe(200);
    const blocked = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "얼어 있는 제안" }),
    });
    expect(blocked.status).toBe(403);
    expect(blocked.json?.code).toBe("writes_frozen");
  });

  it("does not auto-blind when four reports share one IP", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "같은 IP 신고" }),
    });
    const id = created.json?.proposal.id as string;
    for (let index = 0; index < 4; index += 1) {
      const report = await call(
        `/api/proposals/${id}/report`,
        { method: "POST", body: "{}", headers: { "CF-Connecting-IP": "203.0.113.10" } },
        {},
      );
      expect(report.status).toBe(200);
      expect(report.json?.blinded).toBe(false);
    }
    const home = await call("/api/home");
    expect(home.json?.proposals.some((item: { id: string }) => item.id === id)).toBe(true);
  });

  it("blinds a proposal after four reports from distinct IPs", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      body: JSON.stringify({ title: "신고 대상 제안" }),
    });
    const id = created.json?.proposal.id as string;
    let lastBlinded = false;
    for (let index = 0; index < 4; index += 1) {
      const report = await call(
        `/api/proposals/${id}/report`,
        { method: "POST", body: "{}", headers: { "CF-Connecting-IP": `203.0.113.${20 + index}` } },
        {},
      );
      expect(report.status).toBe(200);
      lastBlinded = Boolean(report.json?.blinded);
    }
    expect(lastBlinded).toBe(true);
    const home = await call("/api/home");
    expect(home.json?.proposals.some((item: { id: string }) => item.id === id)).toBe(false);
    expect(home.json?.excluded.some((item: { id: string }) => item.id === id)).toBe(false);
  });

  it("rejects a duplicate normalized title in the same week", async () => {
    const first = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.1" },
      body: JSON.stringify({ title: "점심  메뉴" }),
    });
    expect(first.status).toBe(201);
    const duplicate = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.2" },
      body: JSON.stringify({ title: "점심 메뉴" }),
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.json?.code).toBe("duplicate_title");
  });

  it("fails closed when Turnstile secret is missing outside development", async () => {
    const prod: MakeItPlzEnv = { ...env, ENVIRONMENT: "production", IP_HASH_SALT: "prod-salt" };
    const blocked = await call(
      "/api/proposals",
      { method: "POST", body: JSON.stringify({ title: "시크릿 없는 제안" }) },
      {},
      prod,
    );
    expect(blocked.status).toBe(503);
    expect(blocked.json?.code).toBe("turnstile_unconfigured");

    const unset: MakeItPlzEnv = { ...env, ENVIRONMENT: undefined, IP_HASH_SALT: "prod-salt" };
    const alsoBlocked = await call(
      "/api/proposals",
      { method: "POST", body: JSON.stringify({ title: "환경 없는 제안" }) },
      {},
      unset,
    );
    expect(alsoBlocked.status).toBe(503);
    expect(alsoBlocked.json?.code).toBe("turnstile_unconfigured");
  });

  it("fails closed when IP_HASH_SALT is missing outside development", async () => {
    const prod: MakeItPlzEnv = { ...env, ENVIRONMENT: "production", IP_HASH_SALT: undefined };
    const blocked = await call("/api/me", {}, {}, prod);
    expect(blocked.status).toBe(500);
    expect(blocked.json?.code).toBe("misconfigured");
  });

  it("rejects a Turnstile hostname mismatch when a hostname is configured", async () => {
    const secured: MakeItPlzEnv = { ...env, TURNSTILE_SECRET_KEY: "test-secret", TURNSTILE_HOSTNAME: "makeitplz.pages.dev" };
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => new Response(JSON.stringify({ success: true, hostname: "evil.example" }), { status: 200 });
      const failed = await call(
        "/api/proposals",
        { method: "POST", body: JSON.stringify({ title: "호스트 불일치", turnstileToken: "ok" }) },
        {},
        secured,
      );
      expect(failed.status).toBe(400);
      expect(failed.json?.code).toBe("turnstile_failed");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("carries last week's 2nd and 3rd into the next week at zero votes", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-04",
      label: "2000.01.03 주",
      startsAt: "2000-01-02T15:00:00.000Z",
      voteDeadlineAt: "2000-01-07T14:59:59.000Z",
      shipsAt: "2000-01-09T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      { id: "old-a", weekId: "2027-01-04", title: "1등 아이디어", titleNorm: "1등 아이디어", detail: "", proposerName: "가", status: "voting", voteCount: 10, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T01:00:00.000Z" },
      { id: "old-b", weekId: "2027-01-04", title: "2등 아이디어", titleNorm: "2등 아이디어", detail: "", proposerName: "나", status: "voting", voteCount: 7, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T02:00:00.000Z" },
      { id: "old-c", weekId: "2027-01-04", title: "3등 아이디어", titleNorm: "3등 아이디어", detail: "", proposerName: "다", status: "voting", voteCount: 3, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T03:00:00.000Z" },
      { id: "old-d", weekId: "2027-01-04", title: "4등 아이디어", titleNorm: "4등 아이디어", detail: "", proposerName: "라", status: "voting", voteCount: 1, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T04:00:00.000Z" },
    ]);
    // Launch-week lazy rollover on /api/home may crown before admin POST; either path must carry 2–3.
    const before = await call("/api/home");
    expect(before.status).toBe(200);
    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);
    const winner = await db.select().from(proposals).where(eq(proposals.id, "old-a"));
    expect(winner[0]?.status).toBe("winner");
    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"));
    expect(carried.map((row) => row.title).sort()).toEqual(["2등 아이디어", "3등 아이디어"]);
    expect(carried.every((row) => row.voteCount === 0 && row.carryCount === 1)).toBe(true);
    expect(carried.map((row) => row.carryRank).sort()).toEqual([2, 3]);
  });

  it("enforces turnstile when a secret is configured", async () => {
    const secured: MakeItPlzEnv = { ...env, TURNSTILE_SECRET_KEY: "test-secret" };
    const missing = await call("/api/proposals", { method: "POST", body: JSON.stringify({ title: "캡차 없는 제안" }) }, {}, secured);
    expect(missing.status).toBe(400);
    expect(missing.json?.code).toBe("turnstile_required");

    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 200 });
      const failed = await call(
        "/api/proposals",
        { method: "POST", body: JSON.stringify({ title: "캡차 실패 제안", turnstileToken: "bad" }) },
        {},
        secured,
      );
      expect(failed.status).toBe(400);
      expect(failed.json?.code).toBe("turnstile_failed");

      globalThis.fetch = async () => new Response(JSON.stringify({ success: true }), { status: 200 });
      const passed = await call(
        "/api/proposals",
        { method: "POST", body: JSON.stringify({ title: "캡차 통과 제안", turnstileToken: "ok" }) },
        {},
        secured,
      );
      expect(passed.status).toBe(201);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("accepts a signed Access JWT and rejects the wrong audience", async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const sign = async (aud: string) => {
      const header = encode({ alg: "RS256", kid: "test-key" });
      const payload = encode({ aud, exp: Math.floor(Date.now() / 1000) + 600, email: "dev@makeitplz.dev" });
      const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${header}.${payload}`));
      return `${header}.${payload}.${Buffer.from(signature).toString("base64url")}`;
    };
    const prod: MakeItPlzEnv = {
      ...env,
      ENVIRONMENT: "production",
      IP_HASH_SALT: "prod-salt",
      CF_ACCESS_TEAM_DOMAIN: "makeitplz-test",
      CF_ACCESS_AUD: "expected-aud",
    };
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/cdn-cgi/access/certs")) {
        return new Response(JSON.stringify({ keys: [{ ...jwk, kid: "test-key", alg: "RS256" }] }), { status: 200 });
      }
      return realFetch(input);
    };
    try {
      const good = await call(
        "http://makeitplz.pages.dev/api/admin/overview",
        { headers: { "Cf-Access-Jwt-Assertion": await sign("expected-aud") } },
        {},
        prod,
      );
      expect(good.status).toBe(200);
      const bad = await call(
        "http://makeitplz.pages.dev/api/admin/overview",
        { headers: { "Cf-Access-Jwt-Assertion": await sign("other-aud") } },
        {},
        prod,
      );
      expect(bad.status).toBe(401);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("ships week 0 features into the hall and keeps the seed file in sync", async () => {
    const sql = readFileSync("seed/week0.sql", "utf8");
    expect(sql).toContain("seed-pomodoro");
    expect(sql).toContain("seed-pixel-pet");
    expect(sql).toContain("seed-guestbook");
    expect(sql).toContain("'운영자'");
    expect(sql).not.toContain("집중하는사람");
    expect(sql).not.toMatch(/,\s*48,/);

    const hall = await call("/api/hall");
    expect(hall.status).toBe(200);
    const seeds = (hall.json?.entries as { proposalId: string; proposerName: string; voteCount: number; operatorMade: boolean }[]).filter(
      (entry) => entry.proposalId.startsWith("seed-"),
    );
    expect(seeds.length).toBe(3);
    expect(seeds.every((entry) => entry.operatorMade && entry.proposerName === "운영자" && entry.voteCount === 0)).toBe(true);
  });

  it("holds proposals and guestbook as pending when require_approval is on", async () => {
    const enabled = await call("/api/admin/settings", {
      method: "POST",
      body: JSON.stringify({ requireApproval: true }),
    });
    expect(enabled.status).toBe(200);
    expect(enabled.json?.settings.requireApproval).toBe(true);

    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.40" },
      body: JSON.stringify({ title: "승인 대기 제안", proposerName: "대기자" }),
    });
    expect(created.status).toBe(201);
    expect(created.json?.pending).toBe(true);
    expect(created.json?.proposal.status).toBe("pending");

    const home = await call("/api/home");
    expect(home.json?.proposals.some((item: { title: string }) => item.title === "승인 대기 제안")).toBe(false);

    const id = created.json?.proposal.id as string;
    const approved = await call(`/api/admin/proposals/${id}/approve`, { method: "POST", body: "{}" });
    expect(approved.status).toBe(200);
    expect(approved.json?.proposal.status).toBe("voting");
    const after = await call("/api/home");
    expect(after.json?.proposals.some((item: { id: string }) => item.id === id)).toBe(true);

    const guest = await call("/api/guestbook", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.41" },
      body: JSON.stringify({ nickname: "손님", message: "승인 대기 한 줄" }),
    });
    expect(guest.status).toBe(201);
    expect(guest.json?.entry.pending).toBe(true);
    expect(guest.json?.entry.status).toBe("pending");
    const guestId = guest.json?.entry.id as string;

    const publicList = await call("/api/guestbook");
    expect(publicList.json?.entries.some((entry: { id: string }) => entry.id === guestId)).toBe(false);

    const overview = await call("/api/admin/overview");
    expect(overview.json?.guestbook.some((entry: { id: string; status: string }) => entry.id === guestId && entry.status === "pending")).toBe(true);

    const guestApproved = await call(`/api/admin/guestbook/${guestId}/approve`, { method: "POST", body: "{}" });
    expect(guestApproved.status).toBe(200);
    expect(guestApproved.json?.status).toBe("published");
    const listed = await call("/api/guestbook");
    expect(listed.json?.entries.some((entry: { id: string }) => entry.id === guestId)).toBe(true);
  });

  it("rejects pending proposals and guestbook without exposing them publicly", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });

    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.50" },
      body: JSON.stringify({ title: "거부될 제안" }),
    });
    const proposalId = created.json?.proposal.id as string;
    const rejected = await call(`/api/admin/proposals/${proposalId}/reject`, { method: "POST", body: "{}" });
    expect(rejected.status).toBe(200);
    expect(rejected.json?.proposal.status).toBe("blinded");
    const home = await call("/api/home");
    expect(home.json?.proposals.some((item: { id: string }) => item.id === proposalId)).toBe(false);

    const guest = await call("/api/guestbook", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.51" },
      body: JSON.stringify({ message: "거부될 한 줄" }),
    });
    const guestId = guest.json?.entry.id as string;
    const guestRejected = await call(`/api/admin/guestbook/${guestId}/reject`, { method: "POST", body: "{}" });
    expect(guestRejected.status).toBe(200);
    expect(guestRejected.json?.status).toBe("rejected");
    const listed = await call("/api/guestbook");
    expect(listed.json?.entries.some((entry: { id: string }) => entry.id === guestId)).toBe(false);
  });

  it("keeps pending proposals through rollover and places late approvals on the open voting week", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-18",
      label: "2005.01.03 주",
      startsAt: "2005-01-02T15:00:00.000Z",
      voteDeadlineAt: "2005-01-07T14:59:59.000Z",
      shipsAt: "2005-01-09T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      {
        id: "pend-late",
        weekId: "2027-01-18",
        title: "늦은 승인 후보",
        titleNorm: "늦은 승인 후보",
        detail: "",
        proposerName: "대기",
        status: "pending",
        voteCount: 0,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-18T01:00:00.000Z",
      },
      {
        id: "vote-late-a",
        weekId: "2027-01-18",
        title: "마감 투표 A",
        titleNorm: "마감 투표 A",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-18T02:00:00.000Z",
      },
      {
        id: "vote-late-b",
        weekId: "2027-01-18",
        title: "마감 투표 B",
        titleNorm: "마감 투표 B",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 1,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-18T03:00:00.000Z",
      },
    ]);

    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);
    const stillPending = await db.select().from(proposals).where(eq(proposals.id, "pend-late"));
    expect(stillPending[0]?.status).toBe("pending");
    expect(stillPending[0]?.weekId).toBe("2027-01-18");
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-18")))[0]?.carryProcessed).toBe(1);

    const expected = submissionWeek();
    const approved = await call("/api/admin/proposals/pend-late/approve", { method: "POST", body: "{}" });
    expect(approved.status).toBe(200);
    expect(approved.json?.proposal.status).toBe("voting");
    expect(approved.json?.proposal.weekId).toBe(expected.id);
    expect(approved.json?.proposal.carryCount).toBe(0);
    expect(approved.json?.proposal.carryRank).toBeNull();
    expect(approved.json?.placedInWeekId).toBe(expected.id);
    expect(approved.json?.relocated).toBe(true);
  });

  it("approves in place before the week's vote deadline", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.60" },
      body: JSON.stringify({ title: "마감 전 승인" }),
    });
    const id = created.json?.proposal.id as string;
    const weekId = created.json?.proposal.weekId as string;
    expect(created.json?.proposal.status).toBe("pending");

    const approved = await call(`/api/admin/proposals/${id}/approve`, { method: "POST", body: "{}" });
    expect(approved.status).toBe(200);
    expect(approved.json?.proposal.status).toBe("voting");
    expect(approved.json?.proposal.weekId).toBe(weekId);
    expect(approved.json?.relocated).toBe(false);
    expect(approved.json?.placedInWeekId).toBe(weekId);
  });

  it("skips a week winner when every candidate has zero votes", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-11",
      label: "2001.01.01 주",
      startsAt: "2000-12-31T15:00:00.000Z",
      voteDeadlineAt: "2001-01-05T14:59:59.000Z",
      shipsAt: "2001-01-07T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      { id: "zero-a", weekId: "2027-01-11", title: "무표 후보 A", titleNorm: "무표 후보 A", detail: "", proposerName: "가", status: "voting", voteCount: 0, carryCount: 0, reportCount: 0, createdAt: "2027-01-11T01:00:00.000Z" },
      { id: "zero-b", weekId: "2027-01-11", title: "무표 후보 B", titleNorm: "무표 후보 B", detail: "", proposerName: "나", status: "voting", voteCount: 0, carryCount: 0, reportCount: 0, createdAt: "2027-01-11T02:00:00.000Z" },
    ]);

    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);

    const a = await db.select().from(proposals).where(eq(proposals.id, "zero-a"));
    const b = await db.select().from(proposals).where(eq(proposals.id, "zero-b"));
    expect(a[0]?.status).toBe("voting");
    expect(b[0]?.status).toBe("voting");
    const week = await db.select().from(weeks).where(eq(weeks.id, "2027-01-11"));
    expect(week[0]?.carryProcessed).toBe(1);
    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-18"));
    expect(carried).toEqual([]);
  });
});

describe("plaza build phase and shipped crown", () => {
  it("reports pending_leader before rollover and shipped after ship without needing admin rollover", async () => {
    expect(
      resolvePlazaBuildPhase(false, true, [
        { id: "a", status: "voting", voteCount: 5, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
        { id: "b", status: "voting", voteCount: 2, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("pending_leader");
    expect(
      resolvePlazaBuildPhase(false, true, [
        { id: "a", status: "winner", voteCount: 5, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("winner");
    expect(
      resolvePlazaBuildPhase(false, false, [
        { id: "a", status: "shipped", voteCount: 5, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
        { id: "b", status: "voting", voteCount: 9, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("shipped");
    expect(
      resolvePlazaBuildPhase(false, true, [
        { id: "a", status: "voting", voteCount: 0, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("no_winner");
    expect(
      resolvePlazaBuildPhase(false, true, [
        { id: "a", status: "voting", voteCount: 3, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
        { id: "b", status: "voting", voteCount: 3, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("tie");
    expect(
      resolvePlazaBuildPhase(false, false, [
        { id: "a", status: "impossible", voteCount: 8, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
        { id: "b", status: "voting", voteCount: 5, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("no_winner");
  });

  it("does not crown a second winner when a shipped row already settled the week", async () => {
    const decision = selectRolloverDecision([
      { id: "shipped-one", status: "shipped", voteCount: 2, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      { id: "other", status: "voting", voteCount: 99, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
    ]);
    expect(decision.kind).toBe("winner");
    if (decision.kind === "winner") expect(decision.winner.id).toBe("shipped-one");

    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-11",
      label: "2009.01.05 주",
      startsAt: "2009-01-04T15:00:00.000Z",
      voteDeadlineAt: "2009-01-09T14:59:59.000Z",
      shipsAt: "2009-01-11T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      {
        id: "tie-ship-a",
        weekId: "2027-01-11",
        title: "동점 후 배포",
        titleNorm: "동점 후 배포",
        detail: "",
        proposerName: "가",
        status: "shipped",
        voteCount: 4,
        carryCount: 0,
        reportCount: 0,
        featureId: "w00-pomodoro",
        shippedAt: "2009-01-11T12:00:00.000Z",
        createdAt: "2027-01-11T01:00:00.000Z",
      },
      {
        id: "tie-ship-b",
        weekId: "2027-01-11",
        title: "다른 동점",
        titleNorm: "다른 동점",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 4,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-11T02:00:00.000Z",
      },
      {
        id: "tie-ship-c",
        weekId: "2027-01-11",
        title: "표 많은 후보",
        titleNorm: "표 많은 후보",
        detail: "",
        proposerName: "다",
        status: "voting",
        voteCount: 20,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-11T03:00:00.000Z",
      },
    ]);

    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);
    expect((await db.select().from(proposals).where(eq(proposals.id, "tie-ship-a")))[0]?.status).toBe("shipped");
    expect((await db.select().from(proposals).where(eq(proposals.id, "tie-ship-c")))[0]?.status).toBe("voting");
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-11")))[0]?.carryProcessed).toBe(1);
    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-18"));
    expect(carried.map((row) => row.title).sort()).toEqual(["다른 동점", "표 많은 후보"]);
  });
});

describe("selectRolloverDecision", () => {
  it("does not invent a winner from an all-zero field", async () => {
    const { selectRolloverDecision, selectRolloverWinner } = await import("../worker/services");
    const decision = selectRolloverDecision([
      { id: "a", status: "voting", voteCount: 0, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      { id: "b", status: "voting", voteCount: 0, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
    ]);
    expect(decision.kind).toBe("none");
    expect(decision.ranked).toHaveLength(2);
    expect(selectRolloverWinner(decision.ranked).winner).toBeUndefined();
  });

  it("keeps an explicit winner even at zero votes", async () => {
    const { selectRolloverDecision } = await import("../worker/services");
    const decision = selectRolloverDecision([
      { id: "a", status: "winner", voteCount: 0, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      { id: "b", status: "voting", voteCount: 0, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
    ]);
    expect(decision.kind).toBe("winner");
    if (decision.kind === "winner") expect(decision.winner.id).toBe("a");
  });

  it("picks a clear top when the gap to 2nd exceeds CLOSE_MARGIN", async () => {
    const { CLOSE_MARGIN, selectRolloverDecision } = await import("../worker/services");
    expect(CLOSE_MARGIN).toBe(2);
    const decision = selectRolloverDecision([
      { id: "a", status: "voting", voteCount: 5, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      { id: "b", status: "voting", voteCount: 2, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
    ]);
    expect(decision.kind).toBe("winner");
    if (decision.kind === "winner") expect(decision.winner.id).toBe("a");
  });

  it("reports a tie when two or more share the top vote count", async () => {
    const { selectRolloverDecision } = await import("../worker/services");
    const decision = selectRolloverDecision([
      { id: "a", status: "voting", voteCount: 4, createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
      { id: "b", status: "voting", voteCount: 4, createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
      { id: "c", status: "voting", voteCount: 1, createdAt: "2026-01-01T02:00:00.000Z", carryCount: 0 },
    ]);
    expect(decision.kind).toBe("tie");
    if (decision.kind === "tie") {
      expect(decision.topVotes).toBe(4);
      expect(decision.tied.map((row) => row.id).sort()).toEqual(["a", "b"]);
    }
  });

  it("treats 1st/2nd gaps of 0, 1, and 2 as operator picks, and 3 as a clear win", async () => {
    const { selectRolloverDecision } = await import("../worker/services");
    const base = (votes: [number, number, number?]) =>
      selectRolloverDecision(
        [
          { id: "a", status: "voting", voteCount: votes[0], createdAt: "2026-01-01T00:00:00.000Z", carryCount: 0 },
          { id: "b", status: "voting", voteCount: votes[1], createdAt: "2026-01-01T01:00:00.000Z", carryCount: 0 },
          votes[2] === undefined
            ? null
            : { id: "c", status: "voting", voteCount: votes[2], createdAt: "2026-01-01T02:00:00.000Z", carryCount: 0 },
        ].filter(Boolean) as {
          id: string;
          status: string;
          voteCount: number;
          createdAt: string;
          carryCount: number;
        }[],
      );

    const diff0 = base([5, 5]);
    expect(diff0.kind).toBe("tie");
    if (diff0.kind === "tie") expect(diff0.tied.map((row) => row.id).sort()).toEqual(["a", "b"]);

    const diff1 = base([5, 4]);
    expect(diff1.kind).toBe("tie");
    if (diff1.kind === "tie") expect(diff1.tied.map((row) => row.id).sort()).toEqual(["a", "b"]);

    const diff2 = base([5, 3, 3]);
    expect(diff2.kind).toBe("tie");
    if (diff2.kind === "tie") expect(diff2.tied.map((row) => row.id).sort()).toEqual(["a", "b", "c"]);

    const diff3 = base([5, 2]);
    expect(diff3.kind).toBe("winner");
    if (diff3.kind === "winner") expect(diff3.winner.id).toBe("a");
  });
});

describe("admin rollover ties", () => {
  it("leaves a tied week unprocessed until the operator picks a tied candidate", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-18",
      label: "2002.01.07 주",
      startsAt: "2002-01-06T15:00:00.000Z",
      voteDeadlineAt: "2002-01-11T14:59:59.000Z",
      shipsAt: "2002-01-13T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      { id: "tie-a", weekId: "2027-01-18", title: "동점 A", titleNorm: "동점 A", detail: "", proposerName: "가", status: "voting", voteCount: 6, carryCount: 0, reportCount: 0, createdAt: "2027-01-18T01:00:00.000Z" },
      { id: "tie-b", weekId: "2027-01-18", title: "동점 B", titleNorm: "동점 B", detail: "", proposerName: "나", status: "voting", voteCount: 6, carryCount: 0, reportCount: 0, createdAt: "2027-01-18T02:00:00.000Z" },
      { id: "tie-c", weekId: "2027-01-18", title: "차점 C", titleNorm: "차점 C", detail: "", proposerName: "다", status: "voting", voteCount: 2, carryCount: 0, reportCount: 0, createdAt: "2027-01-18T03:00:00.000Z" },
    ]);

    const first = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(first.status).toBe(200);
    const weekAfter = await db.select().from(weeks).where(eq(weeks.id, "2027-01-18"));
    expect(weekAfter[0]?.carryProcessed).toBe(0);
    expect(weekAfter[0]?.finalized).toBe(0);
    const statuses = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-18"));
    expect(statuses.every((row) => row.status === "voting")).toBe(true);
    expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-25"))).length).toBe(0);

    const overview = await call("/api/admin/overview");
    expect(overview.status).toBe(200);
    const pending = overview.json?.pendingTies as { weekId: string; topVotes: number; candidates: { id: string }[] }[];
    const tie = pending.find((item) => item.weekId === "2027-01-18");
    expect(tie?.topVotes).toBe(6);
    expect(tie?.candidates.map((item) => item.id).sort()).toEqual(["tie-a", "tie-b"]);

    const rejected = await call("/api/admin/proposals/tie-c/winner", {
      method: "POST",
      body: JSON.stringify({ pickReason: "차점은 제외" }),
    });
    expect(rejected.status).toBe(409);
    expect(rejected.json?.code).toBe("tie_only");

    const missingReason = await call("/api/admin/proposals/tie-b/winner", { method: "POST", body: "{}" });
    expect(missingReason.status).toBe(400);
    expect(missingReason.json?.code).toBe("reason_required");

    const secondRollover = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(secondRollover.status).toBe(200);
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-18")))[0]?.carryProcessed).toBe(0);

    const resolved = await call("/api/admin/proposals/tie-b/winner", {
      method: "POST",
      body: JSON.stringify({ pickReason: "완성도가 더 높아요" }),
    });
    expect(resolved.status).toBe(200);
    expect(resolved.json?.proposal.status).toBe("winner");
    expect((await db.select().from(proposals).where(eq(proposals.id, "tie-b")))[0]?.pickReason).toBe("완성도가 더 높아요");
    const weekDone = await db.select().from(weeks).where(eq(weeks.id, "2027-01-18"));
    expect(weekDone[0]?.carryProcessed).toBe(1);
    expect(weekDone[0]?.finalized).toBe(1);
    const winner = await db.select().from(proposals).where(eq(proposals.id, "tie-b"));
    expect(winner[0]?.status).toBe("winner");
    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-25"));
    expect(carried.map((row) => row.title).sort()).toEqual(["동점 A", "차점 C"]);
    expect(carried.every((row) => row.voteCount === 0 && row.carryCount === 1)).toBe(true);

    const after = await call("/api/admin/overview");
    const remainingTies = (after.json?.pendingTies ?? []) as { weekId: string }[];
    expect(remainingTies.some((item) => item.weekId === "2027-01-18")).toBe(false);

    const again = await call("/api/admin/proposals/tie-b/winner", { method: "POST", body: "{}" });
    expect(again.status).toBe(200);
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-18")))[0]?.carryProcessed).toBe(1);
    expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-25"))).length).toBe(2);
  });

  it("Admin load's automatic rollover never picks a tie winner and stays idempotent", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-04",
      label: "2004.02.02 주",
      startsAt: "2004-02-01T15:00:00.000Z",
      voteDeadlineAt: "2004-02-06T14:59:59.000Z",
      shipsAt: "2004-02-08T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      { id: "load-tie-a", weekId: "2027-01-04", title: "로드 동점 A", titleNorm: "로드 동점 A", detail: "", proposerName: "가", status: "voting", voteCount: 5, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T01:00:00.000Z" },
      { id: "load-tie-b", weekId: "2027-01-04", title: "로드 동점 B", titleNorm: "로드 동점 B", detail: "", proposerName: "나", status: "voting", voteCount: 5, carryCount: 0, reportCount: 0, createdAt: "2027-01-04T02:00:00.000Z" },
    ]);

    // Mirrors optional admin rollover + overview (Admin no longer auto-POSTs on open).
    async function adminLoad() {
      const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
      expect(rolled.status).toBe(200);
      const overview = await call("/api/admin/overview");
      expect(overview.status).toBe(200);
      return overview;
    }

    for (let i = 0; i < 3; i += 1) {
      const overview = await adminLoad();
      const pending = (overview.json?.pendingTies ?? []) as { weekId: string; candidates: { id: string }[] }[];
      const tie = pending.find((item) => item.weekId === "2027-01-04");
      expect(tie?.candidates.map((item) => item.id).sort()).toEqual(["load-tie-a", "load-tie-b"]);

      const week = await db.select().from(weeks).where(eq(weeks.id, "2027-01-04"));
      expect(week[0]?.carryProcessed).toBe(0);
      expect(week[0]?.finalized).toBe(0);
      const rows = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-04"));
      expect(rows.every((row) => row.status === "voting")).toBe(true);
      expect(rows.some((row) => row.status === "winner")).toBe(false);
      expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"))).length).toBe(0);
    }

    const picked = await call("/api/admin/proposals/load-tie-a/winner", {
      method: "POST",
      body: JSON.stringify({ pickReason: "로드 테스트 선정" }),
    });
    expect(picked.status).toBe(200);
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-04")))[0]?.carryProcessed).toBe(1);
    expect((await db.select().from(proposals).where(eq(proposals.id, "load-tie-a")))[0]?.status).toBe("winner");
    expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"))).map((row) => row.title)).toEqual(["로드 동점 B"]);

    // After the operator picks, further Admin opens must not re-pick or double-carry.
    for (let i = 0; i < 2; i += 1) {
      const overview = await adminLoad();
      const pending = (overview.json?.pendingTies ?? []) as { weekId: string }[];
      expect(pending.some((item) => item.weekId === "2027-01-04")).toBe(false);
      expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-04")))[0]?.carryProcessed).toBe(1);
      expect((await db.select().from(proposals).where(eq(proposals.id, "load-tie-a")))[0]?.status).toBe("winner");
      expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"))).length).toBe(1);
    }
  });

  it("still auto-picks a clear winner and keeps all-zero skip", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-25",
      label: "2003.01.06 주",
      startsAt: "2003-01-05T15:00:00.000Z",
      voteDeadlineAt: "2003-01-10T14:59:59.000Z",
      shipsAt: "2003-01-12T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      { id: "clear-a", weekId: "2027-01-25", title: "단독 1등", titleNorm: "단독 1등", detail: "", proposerName: "가", status: "voting", voteCount: 9, carryCount: 0, reportCount: 0, createdAt: "2027-01-25T01:00:00.000Z" },
      { id: "clear-b", weekId: "2027-01-25", title: "2등", titleNorm: "2등", detail: "", proposerName: "나", status: "voting", voteCount: 4, carryCount: 0, reportCount: 0, createdAt: "2027-01-25T02:00:00.000Z" },
    ]);
    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);
    expect((await db.select().from(proposals).where(eq(proposals.id, "clear-a")))[0]?.status).toBe("winner");
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-25")))[0]?.carryProcessed).toBe(1);
    expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-02-01"))).map((row) => row.title)).toEqual(["2등"]);
  });
});

describe("operator carry badge lineage", () => {
  it("keeps operatorMade through first and second carry, ignoring visitor nicknames", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-04",
      label: "2008.01.07 주",
      startsAt: "2008-01-06T15:00:00.000Z",
      voteDeadlineAt: "2008-01-11T14:59:59.000Z",
      shipsAt: "2008-01-13T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      {
        id: "seed-candidate-lunch",
        weekId: "2027-01-04",
        title: "점심 메뉴 룰렛",
        titleNorm: "점심 메뉴 룰렛",
        detail: "돌리기",
        proposerName: "운영자",
        status: "voting",
        voteCount: 4,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "seed-candidate-terminal",
        weekId: "2027-01-04",
        title: "바쁜 척 가짜 터미널",
        titleNorm: "바쁜 척 가짜 터미널",
        detail: "컴파일",
        proposerName: "운영자",
        status: "voting",
        voteCount: 3,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
      {
        id: "visitor-top",
        weekId: "2027-01-04",
        title: "방문자 1등",
        titleNorm: "방문자 1등",
        detail: "",
        proposerName: "운영자", // spoofed nickname — must not get operatorMade
        status: "voting",
        voteCount: 10,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T03:00:00.000Z",
      },
    ]);

    const rolled = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled.status).toBe(200);

    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"));
    expect(carried).toHaveLength(2);
    expect(carried.every((row) => row.carryCount === 1)).toBe(true);
    expect(carried.every((row) => !row.id.startsWith("seed-"))).toBe(true);

    // Point home week to the carry week by inserting as if it were current — query ancestry via resolveOperatorMade.
    for (const row of carried) {
      expect(await resolveOperatorMade(db, row)).toBe(true);
    }
    const spoof = (await db.select().from(proposals).where(eq(proposals.id, "visitor-top")))[0]!;
    expect(await resolveOperatorMade(db, spoof)).toBe(false);

    // Second carry: rollover already created 2027-01-11 — reopen it past deadline with votes.
    await db
      .update(weeks)
      .set({
        carryProcessed: 0,
        finalized: 0,
        voteDeadlineAt: "2008-01-18T14:59:59.000Z",
        shipsAt: "2008-01-20T12:00:00.000Z",
      })
      .where(eq(weeks.id, "2027-01-11"));

    const firstCarry = carried[0]!;
    const secondCarry = carried[1]!;
    await db.update(proposals).set({ voteCount: 6 }).where(eq(proposals.id, firstCarry.id));
    await db.update(proposals).set({ voteCount: 2 }).where(eq(proposals.id, secondCarry.id));
    await db.insert(proposals).values({
      id: "other-visitor",
      weekId: "2027-01-11",
      title: "다른 방문",
      titleNorm: "다른 방문",
      detail: "",
      proposerName: "누군가",
      status: "voting",
      voteCount: 10,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-01-11T04:00:00.000Z",
    });

    const rolled2 = await call("/api/admin/rollover", { method: "POST", body: "{}" });
    expect(rolled2.status).toBe(200);
    const secondGen = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-18"));
    const opSecond = secondGen.filter((row) => row.sourceProposalId === firstCarry.id || row.sourceProposalId === secondCarry.id);
    expect(opSecond.length).toBeGreaterThanOrEqual(1);
    for (const row of opSecond) {
      expect(row.carryCount).toBe(2);
      expect(await resolveOperatorMade(db, row)).toBe(true);
    }

    // Ship a second-carry operator row and confirm hall.operatorMade
    const toShip = opSecond[0]!;
    await db.update(proposals).set({ status: "shipped", shippedAt: "2008-01-20T12:00:00.000Z", featureId: "w00-pomodoro" }).where(eq(proposals.id, toShip.id));
    const hall = await call("/api/hall");
    const entry = (hall.json?.entries as { proposalId: string; operatorMade: boolean }[]).find((item) => item.proposalId === toShip.id);
    expect(entry?.operatorMade).toBe(true);

    expect(shareDescription("운영자", true)).toBe("운영자가 올린 예시 후보예요. 1등은 AI 봇이 만들어 다음 주에 추가해요.");
  });
});

describe("late proposal approval", () => {
  it("places approvals before launchPlazaAt onto the first launch round", async () => {
    const db = getDb(env.DB);
    // prepareDb already created the 2026-12-28 week row (current week on Dec 30).
    await db.insert(proposals).values({
      id: "pend-weekend",
      weekId: "2026-12-28",
      title: "주말 승인",
      titleNorm: "주말 승인",
      detail: "",
      proposerName: "대기",
      status: "pending",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2026-12-29T01:00:00.000Z",
    });

    const beforeLaunch = new Date("2027-01-02T02:00:00.000Z"); // Sat 11:00 KST
    expect(currentWeek(beforeLaunch).id).toBe("2026-12-28");
    expect(currentWeek(beforeLaunch).voteOpen).toBe(false);
    expect(submissionWeek(beforeLaunch).id).toBe("2027-01-04");

    const result = await approveProposal(env, "pend-weekend", beforeLaunch);
    expect(result.relocated).toBe(true);
    expect(result.placedInWeekId).toBe("2027-01-04");
    expect(result.proposal.status).toBe("voting");
    expect(result.proposal.carryCount).toBe(0);
    expect(result.proposal.carryRank).toBeNull();
    const row = (await db.select().from(proposals).where(eq(proposals.id, "pend-weekend")))[0];
    expect(row?.weekId).toBe("2027-01-04");
    expect(row?.carryCount).toBe(0);
  });

  it("places approvals after launchPlazaAt onto the newly opened week", async () => {
    const db = getDb(env.DB);
    await db.insert(proposals).values({
      id: "pend-after-ship",
      weekId: "2026-12-28",
      title: "배포 후 승인",
      titleNorm: "배포 후 승인",
      detail: "",
      proposerName: "대기",
      status: "pending",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2026-12-29T01:00:00.000Z",
    });

    const afterLaunch = new Date("2027-01-02T03:05:00.000Z"); // Sat 12:05 KST — round 1 open
    expect(currentWeek(afterLaunch).id).toBe("2027-01-04");
    expect(submissionWeek(afterLaunch).id).toBe("2027-01-04");

    const result = await approveProposal(env, "pend-after-ship", afterLaunch);
    expect(result.relocated).toBe(true);
    expect(result.placedInWeekId).toBe("2027-01-04");
    expect(result.proposal.carryCount).toBe(0);
  });

  it("rejects duplicate titles in the target week and leaves the proposal pending", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-25",
      label: "2006.01.02 주",
      startsAt: "2006-01-01T15:00:00.000Z",
      voteDeadlineAt: "2006-01-06T14:59:59.000Z",
      shipsAt: "2006-01-08T12:00:00.000Z",
      carryProcessed: 1,
      finalized: 1,
    });
    const open = submissionWeek();
    await db.insert(proposals).values([
      {
        id: "dup-existing",
        weekId: open.id,
        title: "중복 제목",
        titleNorm: "중복 제목",
        detail: "",
        proposerName: "기존",
        status: "voting",
        voteCount: 2,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2026-01-01T01:00:00.000Z",
      },
      {
        id: "dup-pending",
        weekId: "2027-01-25",
        title: "중복 제목",
        titleNorm: "중복 제목",
        detail: "",
        proposerName: "대기",
        status: "pending",
        voteCount: 0,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-25T01:00:00.000Z",
      },
    ]);

    const failed = await call("/api/admin/proposals/dup-pending/approve", { method: "POST", body: "{}" });
    expect(failed.status).toBe(409);
    expect(failed.json?.code).toBe("duplicate_title");
    const still = (await db.select().from(proposals).where(eq(proposals.id, "dup-pending")))[0];
    expect(still?.status).toBe("pending");
    expect(still?.weekId).toBe("2027-01-25");
  });

  it("does not consume carry slots when a late approval lands on the open week", async () => {
    const db = getDb(env.DB);
    const open = submissionWeek();
    await db.insert(proposals).values([
      {
        id: "already-carried-2",
        weekId: open.id,
        title: "이월 2위",
        titleNorm: "이월 2위",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 0,
        carryCount: 1,
        carryRank: 2,
        reportCount: 0,
        createdAt: "2026-01-01T01:00:00.000Z",
      },
      {
        id: "already-carried-3",
        weekId: open.id,
        title: "이월 3위",
        titleNorm: "이월 3위",
        detail: "",
        proposerName: "다",
        status: "voting",
        voteCount: 0,
        carryCount: 1,
        carryRank: 3,
        reportCount: 0,
        createdAt: "2026-01-01T02:00:00.000Z",
      },
    ]);
    await db.insert(weeks).values({
      id: "2027-02-01",
      label: "2007.01.01 주",
      startsAt: "2006-12-31T15:00:00.000Z",
      voteDeadlineAt: "2007-01-05T14:59:59.000Z",
      shipsAt: "2007-01-07T12:00:00.000Z",
      carryProcessed: 1,
      finalized: 1,
    });
    await db.insert(proposals).values({
      id: "pend-fresh",
      weekId: "2027-02-01",
      title: "신선 승인",
      titleNorm: "신선 승인",
      detail: "",
      proposerName: "대기",
      status: "pending",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-02-01T04:00:00.000Z",
    });

    const approved = await call("/api/admin/proposals/pend-fresh/approve", { method: "POST", body: "{}" });
    expect(approved.status).toBe(200);
    expect(approved.json?.placedInWeekId).toBe(open.id);
    expect(approved.json?.proposal.carryCount).toBe(0);
    expect(approved.json?.proposal.carryRank).toBeNull();
    const carriedStill = await db.select().from(proposals).where(eq(proposals.weekId, open.id));
    expect(carriedStill.filter((row) => row.carryCount === 1)).toHaveLength(2);
    expect(carriedStill.find((row) => row.id === "pend-fresh")?.carryCount).toBe(0);
  });
});

describe("admin rollover after week0 seed", () => {
  function freshWeek0Env(): { env: MakeItPlzEnv; sqlite: DatabaseSync } {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(readFileSync("migrations/0001_init.sql", "utf8"));
    sqlite.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
    sqlite.exec(readFileSync("migrations/0005_vote_integrity.sql", "utf8"));
    sqlite.exec(readFileSync("migrations/0006_owner_token_pick_reason.sql", "utf8"));
    sqlite.exec(readFileSync("seed/week0.sql", "utf8"));
    return {
      sqlite,
      env: {
        DB: createD1(sqlite),
        ENVIRONMENT: "production",
        ADMIN_TOKEN: "rollover-token",
        IP_HASH_SALT: "test-salt",
      },
    };
  }

  async function adminRollover(customEnv: MakeItPlzEnv) {
    return call(
      "http://makeitplz.pages.dev/api/admin/rollover",
      {
        method: "POST",
        headers: { Authorization: "Bearer rollover-token" },
        body: "{}",
      },
      {},
      customEnv,
    );
  }

  it("seeds launch candidates on the first rollover against a week0-only DB", async () => {
    const { env, sqlite } = freshWeek0Env();
    expect(sqlite.prepare("SELECT value FROM settings WHERE key='candidates_seeded'").get()).toEqual({
      value: "0",
    });
    const first = await adminRollover(env);
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ ok: true });
    expect(sqlite.prepare("SELECT value FROM settings WHERE key='candidates_seeded'").get()).toEqual({
      value: "1",
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM proposals WHERE id LIKE 'seed-candidate%'").get()).toEqual({
      n: 10,
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM admin_audit WHERE action='rollover'").get()).toEqual({
      n: 1,
    });

    const second = await adminRollover(env);
    expect(second.status).toBe(200);
    expect(sqlite.prepare("SELECT count(*) AS n FROM proposals WHERE id LIKE 'seed-candidate%'").get()).toEqual({
      n: 10,
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM admin_audit WHERE action='rollover'").get()).toEqual({
      n: 2,
    });
  });

  it("returns a structured error when DB is not bound", async () => {
    const customEnv = {
      ENVIRONMENT: "production",
      ADMIN_TOKEN: "rollover-token",
      IP_HASH_SALT: "test-salt",
    } as unknown as MakeItPlzEnv;
    const failed = await adminRollover(customEnv);
    expect(failed.status).toBe(503);
    expect(failed.json).toMatchObject({ code: "db_unconfigured" });
  });

  it("rolls back candidate seeding when the D1 batch fails mid-way", async () => {
    const { env, sqlite } = freshWeek0Env();
    const base = env.DB;
    let batches = 0;
    env.DB = {
      prepare: (sql: string) => base.prepare(sql),
      batch: async (statements: unknown[]) => {
        batches += 1;
        if (batches >= 2) throw new Error("simulated batch failure");
        return base.batch(statements as never);
      },
      exec: (sql: string) => base.exec(sql),
    } as unknown as D1Database;

    const failed = await adminRollover(env);
    expect(failed.status).toBe(500);
    expect(failed.json).toMatchObject({ code: "internal", step: "seed_candidates" });
    expect(sqlite.prepare("SELECT value FROM settings WHERE key='candidates_seeded'").get()).toEqual({
      value: "0",
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM proposals WHERE id LIKE 'seed-candidate%'").get()).toEqual({
      n: 0,
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM admin_audit").get()).toEqual({ n: 0 });
  });
});

describe("migration 0002", () => {
  it("dedupes existing titles before creating the unique index", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(readFileSync("migrations/0001_init.sql", "utf8"));
    sqlite.exec(`INSERT INTO proposals (
      id, week_id, title, detail, proposer_name, status, vote_count, carry_count, report_count, created_at
    ) VALUES
      ('dup-a', '2026-12-21', '같은 제목', '', '가', 'voting', 0, 0, 0, '2026-12-21T00:00:00.000Z'),
      ('dup-b', '2026-12-21', '같은 제목', '', '나', 'voting', 0, 0, 0, '2026-12-21T00:01:00.000Z');`);
    sqlite.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
    const rows = sqlite.prepare("SELECT id, title_norm FROM proposals ORDER BY id").all() as { id: string; title_norm: string }[];
    expect(rows).toEqual([
      { id: "dup-a", title_norm: "같은 제목" },
      { id: "dup-b", title_norm: "같은 제목#dup-b" },
    ]);
  });
});

describe("thursday ship cycle, overlap, and fallback", () => {
  const staleSundayShip = "2027-01-10T12:00:00.000Z";

  async function insertWeek(id: string, flags: { carryProcessed: number; finalized: number }, shipsAt = staleSundayShip) {
    const db = getDb(env.DB);
    await db
      .insert(weeks)
      .values({
        id,
        label: `${id.replaceAll("-", ".")} 주`,
        startsAt: `${id}T00:00:00.000Z`,
        voteDeadlineAt: "2099-01-01T00:00:00.000Z",
        shipsAt,
        carryProcessed: flags.carryProcessed,
        finalized: flags.finalized,
      })
      .onConflictDoUpdate({
        target: weeks.id,
        set: { shipsAt, carryProcessed: flags.carryProcessed, finalized: flags.finalized },
      });
  }

  it("derives Thursday ship times from the week id and ignores stale stored ships_at", async () => {
    await insertWeek("2027-01-04", { carryProcessed: 1, finalized: 1 }, "2027-01-10T12:00:00.000Z");
    await insertWeek("2027-01-11", { carryProcessed: 0, finalized: 0 }, "2027-01-17T12:00:00.000Z");
    const db = getDb(env.DB);
    await db.insert(proposals).values({
      id: "win-0104",
      weekId: "2027-01-04",
      title: "지난주 1등 기능",
      titleNorm: "지난주 1등 기능",
      detail: "",
      proposerName: "가",
      status: "winner",
      voteCount: 9,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-01-04T01:00:00.000Z",
    });

    const duringVote = new Date("2027-01-11T03:00:00.000Z"); // Mon 12:00 KST, voting open
    expect(currentWeek(duringVote).id).toBe("2027-01-11");
    expect(currentWeek(duringVote).voteOpen).toBe(true);
    const home = await listHome(env, "votes", duringVote);
    expect(home.week.shipsAt).toBe("2027-01-21T12:00:00.000Z");
    expect(home.week.switchesAt).toBe("2027-01-15T14:59:59.000Z");
    expect(home.previousBuild?.phase).toBe("winner");
    expect(home.previousBuild?.title).toBe("지난주 1등 기능");
    expect(home.previousBuild?.shipsAt).toBe("2027-01-14T12:00:00.000Z");
    expect(home.previousBuild?.shipDeadlineAt).toBe("2027-01-15T14:59:59.000Z");
    expect(home.previousBuild?.shipsAt).not.toBe("2027-01-10T12:00:00.000Z");
  });

  it("hides pre-launch test weeks from the build card", async () => {
    const db = getDb(env.DB);
    await insertWeek("2026-12-28", { carryProcessed: 1, finalized: 1 }, "2027-01-03T12:00:00.000Z");
    await db.insert(proposals).values({
      id: "prelaunch-win",
      weekId: "2026-12-28",
      title: "시험 주 1등",
      titleNorm: "시험 주 1등",
      detail: "",
      proposerName: "가",
      status: "winner",
      voteCount: 4,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2026-12-28T01:00:00.000Z",
    });
    const launchMonday = new Date("2027-01-04T03:00:00.000Z");
    expect(currentWeek(launchMonday).id).toBe("2027-01-04");
    const home = await listHome(env, "votes", launchMonday);
    expect(home.previousBuild).toBeNull();
  });

  it("reports each previous-build state and keeps pending proposals private", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 0, finalized: 0 });
    await db.insert(proposals).values([
      {
        id: "lead-a",
        weekId: "2027-01-04",
        title: "단독 선두",
        titleNorm: "단독 선두",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 6,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "lead-b",
        weekId: "2027-01-04",
        title: "이등",
        titleNorm: "이등",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 2,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
      {
        id: "secret-pending",
        weekId: "2027-01-04",
        title: "비공개 대기",
        titleNorm: "비공개 대기",
        detail: "",
        proposerName: "대기",
        status: "pending",
        voteCount: 0,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T03:00:00.000Z",
      },
    ]);

    const afterSwitch = new Date("2027-01-11T03:00:00.000Z");
    expect(
      resolvePlazaBuildPhase(false, true, [
        { id: "lead-a", status: "voting", voteCount: 6, createdAt: "2027-01-04T01:00:00.000Z", carryCount: 0 },
        { id: "lead-b", status: "voting", voteCount: 2, createdAt: "2027-01-04T02:00:00.000Z", carryCount: 0 },
      ]),
    ).toBe("pending_leader");
    let home = await listHome(env, "votes", afterSwitch);
    expect(home.previousBuild?.phase).toBe("winner");
    expect(home.previousBuild?.title).toBe("단독 선두");
    expect(JSON.stringify(home.previousBuild)).not.toContain("비공개 대기");
    expect(JSON.stringify(home.previousBuild)).not.toContain("secret-pending");

    await db.update(weeks).set({ carryProcessed: 1, finalized: 1 }).where(eq(weeks.id, "2027-01-04"));
    await db.update(proposals).set({ status: "winner" }).where(eq(proposals.id, "lead-a"));
    home = await listHome(env, "votes", afterSwitch);
    expect(home.previousBuild?.phase).toBe("winner");

    const afterTarget = new Date("2027-01-14T13:00:00.000Z"); // Thu 22:00 KST, still before Friday deadline
    home = await listHome(env, "votes", afterTarget);
    expect(home.week.voteOpen).toBe(true);
    expect(home.previousBuild?.phase).toBe("winner");
    expect(Date.parse(home.previousBuild!.shipsAt)).toBeLessThan(afterTarget.getTime());
    expect(home.previousBuild?.delayed).toBe(false);

    await db
      .update(proposals)
      .set({ status: "shipped", featureId: "w00-pomodoro", shippedAt: "2027-01-14T12:10:00.000Z" })
      .where(eq(proposals.id, "lead-a"));
    home = await listHome(env, "votes", afterSwitch);
    expect(home.previousBuild?.phase).toBe("shipped");
    expect(home.previousBuild?.featureId).toBe("w00-pomodoro");
  });

  it("shows a tie and a delayed unshipped winner after the next vote closes", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 0, finalized: 0 });
    await db.insert(proposals).values([
      {
        id: "tie-build-a",
        weekId: "2027-01-04",
        title: "동점 A",
        titleNorm: "동점 A",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "tie-build-b",
        weekId: "2027-01-04",
        title: "동점 B",
        titleNorm: "동점 B",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
    ]);
    const votingNext = new Date("2027-01-11T03:00:00.000Z");
    let home = await listHome(env, "votes", votingNext);
    expect(home.previousBuild?.phase).toBe("tie");

    await db.delete(proposals).where(eq(proposals.weekId, "2027-01-04"));
    await db.update(weeks).set({ carryProcessed: 1, finalized: 1 }).where(eq(weeks.id, "2027-01-04"));
    await db.insert(proposals).values({
      id: "late-win",
      weekId: "2027-01-04",
      title: "지연된 1등",
      titleNorm: "지연된 1등",
      detail: "",
      proposerName: "가",
      status: "winner",
      voteCount: 7,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-01-04T01:00:00.000Z",
    });
    const afterNextClose = new Date("2027-01-15T15:00:00.000Z"); // Sat 00:00 KST after Fri 1/15 close
    expect(currentWeek(afterNextClose).id).toBe("2027-01-18");
    expect(currentWeek(afterNextClose).voteOpen).toBe(true);
    home = await listHome(env, "votes", afterNextClose);
    expect(home.previousBuilds?.some((item) => item.title === "지연된 1등" && item.delayed)).toBe(true);
  });

  it("withdraws an unvoted carry copy when promoting a runner-up, and refuses if it has votes", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 1, finalized: 1 });
    await insertWeek("2027-01-11", { carryProcessed: 0, finalized: 0 });
    await db.insert(proposals).values([
      {
        id: "orig-win",
        weekId: "2027-01-04",
        title: "원래 1등",
        titleNorm: "원래 1등",
        detail: "",
        proposerName: "가",
        status: "impossible",
        impossibleReason: "time",
        impossibleComment: "한 주에 맞추기 어려움",
        voteCount: 8,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "runner-up",
        weekId: "2027-01-04",
        title: "차순위 기능",
        titleNorm: "차순위 기능",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
      {
        id: "carry-runner",
        weekId: "2027-01-11",
        title: "차순위 기능",
        titleNorm: "차순위 기능",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 0,
        carryCount: 1,
        carryRank: 2,
        reportCount: 0,
        sourceProposalId: "runner-up",
        createdAt: "2027-01-09T01:00:00.000Z",
      },
    ]);

    const afterSwitch = new Date("2027-01-11T03:00:00.000Z");
    const choosing = await listHome(env, "votes", afterSwitch);
    expect(choosing.previousBuild?.phase).toBe("no_winner");
    expect(choosing.previousBuild?.fallback).toBe("choosing");
    expect(choosing.previousBuild?.excludedWinner?.comment).toBe("한 주에 맞추기 어려움");

    const promoted = await call("/api/admin/proposals/runner-up/winner", { method: "POST", body: "{}" });
    expect(promoted.status).toBe(200);
    expect((await db.select().from(proposals).where(eq(proposals.id, "runner-up")))[0]?.status).toBe("winner");
    const withdrawn = (await db.select().from(proposals).where(eq(proposals.id, "carry-runner")))[0];
    expect(withdrawn?.status).toBe("impossible");
    expect(withdrawn?.impossibleReason).toBe("policy");
    expect(withdrawn?.impossibleComment).toBe("차순위로 제작하게 되어 이번 투표에서 뺐어요.");

    const building = await listHome(env, "votes", afterSwitch);
    expect(building.previousBuild?.phase).toBe("winner");
    expect(building.previousBuild?.fallback).toBe("building");
    expect(building.previousBuild?.title).toBe("차순위 기능");

    await db.update(proposals).set({ status: "voting" }).where(eq(proposals.id, "runner-up"));
    await db
      .update(proposals)
      .set({ status: "voting", voteCount: 2, impossibleReason: null, impossibleComment: null })
      .where(eq(proposals.id, "carry-runner"));
    const promotedAgain = await call("/api/admin/proposals/runner-up/winner", { method: "POST", body: "{}" });
    expect(promotedAgain.status).toBe(200);
    const votedCopy = (await db.select().from(proposals).where(eq(proposals.id, "carry-runner")))[0];
    expect(votedCopy?.status).toBe("impossible");
    expect(votedCopy?.voteCount).toBe(2);
    expect(votedCopy?.impossibleComment).toBe("차순위로 제작하게 되어 이번 투표에서 뺐어요.");
  });

  it("lazy-rolls at Friday close and places Saturday late approvals on the open round", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 0, finalized: 0 });
    await db.insert(proposals).values([
      {
        id: "fri-a",
        weekId: "2027-01-04",
        title: "금요일 1등",
        titleNorm: "금요일 1등",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "fri-b",
        weekId: "2027-01-04",
        title: "금요일 2등",
        titleNorm: "금요일 2등",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 2,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
      {
        id: "sat-pending",
        weekId: "2027-01-04",
        title: "토요일 승인",
        titleNorm: "토요일 승인",
        detail: "",
        proposerName: "대기",
        status: "pending",
        voteCount: 0,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-08T01:00:00.000Z",
      },
    ]);
    const saturday = new Date("2027-01-08T15:00:00.000Z"); // Sat 00:00 KST
    expect(currentWeek(saturday).id).toBe("2027-01-11");
    const home = await listHome(env, "votes", saturday);
    expect(home.week.id).toBe("2027-01-11");
    expect((await db.select().from(proposals).where(eq(proposals.id, "fri-a")))[0]?.status).toBe("winner");
    expect((await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"))).some((row) => row.title === "금요일 2등")).toBe(
      true,
    );

    const approved = await approveProposal(env, "sat-pending", saturday);
    expect(approved.placedInWeekId).toBe("2027-01-11");
    expect(approved.proposal.weekId).toBe("2027-01-11");
  });

  it("lazy-rolls a closed launch week on home read and stays idempotent", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 0, finalized: 0 }, "2027-01-03T12:00:00.000Z");
    await db
      .update(weeks)
      .set({ voteDeadlineAt: "2027-01-08T14:59:59.000Z", shipsAt: "2027-01-10T12:00:00.000Z" })
      .where(eq(weeks.id, "2027-01-04"));
    await db.insert(proposals).values([
      {
        id: "lazy-a",
        weekId: "2027-01-04",
        title: "레이지 1등",
        titleNorm: "레이지 1등",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "lazy-b",
        weekId: "2027-01-04",
        title: "레이지 2등",
        titleNorm: "레이지 2등",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 2,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
    ]);
    const afterClose = new Date("2027-01-12T03:00:00.000Z");
    const [first, second] = await Promise.all([listHome(env, "votes", afterClose), listHome(env, "votes", afterClose)]);
    expect(first.week.id).toBe("2027-01-11");
    expect(second.previousBuild?.title).toBe("레이지 1등");
    expect((await db.select().from(proposals).where(eq(proposals.id, "lazy-a")))[0]?.status).toBe("winner");
    const carried = await db.select().from(proposals).where(eq(proposals.weekId, "2027-01-11"));
    expect(carried.filter((row) => row.title === "레이지 2등")).toHaveLength(1);
  });

  it("does not lazy-roll when writes are frozen or the week is a tie", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 0, finalized: 0 });
    await db.insert(proposals).values([
      {
        id: "frz-a",
        weekId: "2027-01-04",
        title: "동결 1등",
        titleNorm: "동결 1등",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 3,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
    ]);
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ writesFrozen: true }) });
    await listHome(env, "votes", new Date("2027-01-12T03:00:00.000Z"));
    expect((await db.select().from(proposals).where(eq(proposals.id, "frz-a")))[0]?.status).toBe("voting");

    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ writesFrozen: false }) });
    await db.delete(proposals).where(eq(proposals.weekId, "2027-01-04"));
    await db.insert(proposals).values([
      {
        id: "tie-lazy-a",
        weekId: "2027-01-04",
        title: "동점 레이지 A",
        titleNorm: "동점 레이지 A",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "tie-lazy-b",
        weekId: "2027-01-04",
        title: "동점 레이지 B",
        titleNorm: "동점 레이지 B",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T02:00:00.000Z",
      },
    ]);
    await listHome(env, "votes", new Date("2027-01-12T03:00:00.000Z"));
    await listHome(env, "votes", new Date("2027-01-12T03:00:00.000Z"));
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-04")))[0]?.carryProcessed).toBe(0);
  });

  it("keeps an overdue winner visible beside a newer winner", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 1, finalized: 1 });
    await insertWeek("2027-01-11", { carryProcessed: 1, finalized: 1 });
    await db.insert(proposals).values([
      {
        id: "old-delay",
        weekId: "2027-01-04",
        title: "밀린 1등",
        titleNorm: "밀린 1등",
        detail: "",
        proposerName: "가",
        status: "winner",
        voteCount: 6,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "new-win",
        weekId: "2027-01-11",
        title: "이번 제작 1등",
        titleNorm: "이번 제작 1등",
        detail: "",
        proposerName: "나",
        status: "winner",
        voteCount: 4,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-11T01:00:00.000Z",
      },
    ]);
    const home = await listHome(env, "votes", new Date("2027-01-19T03:00:00.000Z"));
    expect(home.previousBuilds?.[0]?.title).toBe("밀린 1등");
    expect(home.previousBuilds?.map((item) => item.title)).toEqual(["밀린 1등", "이번 제작 1등"]);
  });

  it("hides a two-week-old shipped or choosing build unless it is delayed", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 1, finalized: 1 });
    await insertWeek("2027-01-11", { carryProcessed: 1, finalized: 1 });
    await db.insert(proposals).values([
      {
        id: "old-shipped",
        weekId: "2027-01-04",
        title: "이미 공개된 1등",
        titleNorm: "이미 공개된 1등",
        detail: "",
        proposerName: "가",
        status: "shipped",
        voteCount: 8,
        carryCount: 0,
        reportCount: 0,
        featureId: "w00-pomodoro",
        shippedAt: "2027-01-14T12:00:00.000Z",
        createdAt: "2027-01-04T01:00:00.000Z",
      },
      {
        id: "last-win",
        weekId: "2027-01-11",
        title: "지난주 제작 1등",
        titleNorm: "지난주 제작 1등",
        detail: "",
        proposerName: "나",
        status: "winner",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-11T01:00:00.000Z",
      },
    ]);
    const voting = new Date("2027-01-19T03:00:00.000Z");
    let home = await listHome(env, "votes", voting);
    expect(home.previousBuilds?.map((item) => item.title)).toEqual(["지난주 제작 1등"]);

    await db
      .update(proposals)
      .set({ status: "winner", shippedAt: null, featureId: null })
      .where(eq(proposals.id, "old-shipped"));
    home = await listHome(env, "votes", voting);
    expect(home.previousBuilds?.some((item) => item.title === "이미 공개된 1등" && item.delayed)).toBe(true);
  });

  it("does not treat a withdrawn carry copy as the excluded winner", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-11", { carryProcessed: 1, finalized: 1 });
    await db.insert(proposals).values([
      {
        id: "copy-withdrawn",
        weekId: "2027-01-11",
        title: "이월 철회 복사본",
        titleNorm: "이월 철회 복사본",
        detail: "",
        proposerName: "가",
        status: "impossible",
        impossibleReason: "policy",
        impossibleComment: "차순위로 제작하게 되어 이번 투표에서 뺐어요.",
        voteCount: 12,
        carryCount: 1,
        reportCount: 0,
        createdAt: "2027-01-11T01:00:00.000Z",
      },
      {
        id: "week-win",
        weekId: "2027-01-11",
        title: "그 주 1등",
        titleNorm: "그 주 1등",
        detail: "",
        proposerName: "나",
        status: "winner",
        voteCount: 4,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-11T02:00:00.000Z",
      },
    ]);
    const home = await listHome(env, "votes", new Date("2027-01-19T03:00:00.000Z"));
    expect(home.previousBuild?.title).toBe("그 주 1등");
    expect(home.previousBuild?.excludedWinner).toBeNull();
    expect(home.previousBuild?.fallback).toBeNull();
  });

  it("does not treat an all-zero excluded candidate as a fallback winner", async () => {
    const db = getDb(env.DB);
    await insertWeek("2027-01-04", { carryProcessed: 1, finalized: 1 });
    await db.insert(proposals).values({
      id: "zero-imp",
      weekId: "2027-01-04",
      title: "0표 제외",
      titleNorm: "0표 제외",
      detail: "",
      proposerName: "가",
      status: "impossible",
      impossibleReason: "time",
      impossibleComment: "표 없음",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-01-04T01:00:00.000Z",
    });
    const home = await listHome(env, "votes", new Date("2027-01-12T03:00:00.000Z"));
    expect(home.previousBuild).toBeNull();
  });

  it("keeps overview settings and proposal/guestbook identity fields", async () => {
    const overview = await call("/api/admin/overview");
    expect(overview.status).toBe(200);
    expect(typeof overview.json?.settings.requireApproval).toBe("boolean");
    expect(Array.isArray(overview.json?.proposals)).toBe(true);
    expect(Array.isArray(overview.json?.guestbook)).toBe(true);
    expect(Array.isArray(overview.json?.builds)).toBe(true);
    for (const row of overview.json?.proposals ?? []) {
      expect(typeof row.id).toBe("string");
      expect(typeof row.status).toBe("string");
    }
    for (const row of overview.json?.guestbook ?? []) {
      expect(typeof row.id).toBe("string");
      expect(typeof row.status).toBe("string");
    }
  });
});

describe("pre-launch guards", () => {
  const afterFridayClose = new Date("2027-01-02T02:00:00.000Z"); // Sat 11:00 KST — still pre-launch
  const beforeLaunch = new Date("2027-01-02T02:59:59.000Z"); // Sat 11:59:59 KST
  const atLaunch = new Date("2027-01-02T03:00:00.000Z"); // Sat 12:00:00 KST

  it("does not finalize or carry week 2026-12-28 after its Friday close", async () => {
    vi.setSystemTime(afterFridayClose);
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2026-12-28",
      label: "2026.12.28 주",
      startsAt: "2026-12-27T15:00:00.000Z",
      voteDeadlineAt: "2027-01-01T14:59:59.000Z",
      shipsAt: SCHEDULE.launchPlazaAt,
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values({
      id: "prelaunch-leader",
      weekId: "2026-12-28",
      title: "사전 런칭 리더",
      titleNorm: "사전 런칭 리더",
      detail: "",
      proposerName: "가",
      status: "voting",
      voteCount: 8,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2026-12-28T01:00:00.000Z",
    });

    await prepareDb(env, afterFridayClose);
    const week = await db.select().from(weeks).where(eq(weeks.id, "2026-12-28"));
    expect(week[0]?.carryProcessed).toBe(0);
    expect(week[0]?.finalized).toBe(0);
    const leader = await db.select().from(proposals).where(eq(proposals.id, "prelaunch-leader"));
    expect(leader[0]?.status).toBe("voting");
    expect(leader[0]?.weekId).toBe("2026-12-28");
    const leaked = await db.select().from(proposals).where(eq(proposals.weekId, SCHEDULE.launchDate));
    expect(leaked.some((row) => row.sourceProposalId === "prelaunch-leader")).toBe(false);
  });

  it("files new proposals into 2027-01-04 before launchPlazaAt", async () => {
    const created = await createProposal(
      env,
      { title: "사전 제안", detail: "", proposerName: "테스터" },
      beforeLaunch,
    );
    expect(created.proposal.weekId).toBe("2027-01-04");
    expect(submissionWeek(beforeLaunch).id).toBe("2027-01-04");
  });

  it("refuses votes before launchPlazaAt and accepts at the open instant", async () => {
    const db = getDb(env.DB);
    await db.insert(proposals).values({
      id: "seed-vote-block",
      weekId: "2026-12-28",
      title: "투표 차단 후보",
      titleNorm: "투표 차단 후보",
      detail: "",
      proposerName: "가",
      status: "voting",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2026-12-28T02:00:00.000Z",
    });
    await db.insert(proposals).values({
      id: "seed-vote-open",
      weekId: "2027-01-04",
      title: "투표 오픈 후보",
      titleNorm: "투표 오픈 후보",
      detail: "",
      proposerName: "나",
      status: "voting",
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt: "2027-01-02T01:00:00.000Z",
    });
    await expect(toggleVote(env, "seed-vote-block", "voter-hash", "ip-hash", beforeLaunch)).rejects.toMatchObject({
      status: 409,
      code: "prelaunch_vote",
      message: preLaunchVoteMessage(),
    });
    expect(preLaunchVoteMessage()).toContain("1회차 투표");
    expect(preLaunchVoteMessage()).toContain("12:00 KST");

    expect(currentWeek(atLaunch).voteOpen).toBe(true);
    const voted = await toggleVote(env, "seed-vote-open", "voter-hash-open", "ip-hash-open", atLaunch);
    expect(voted.voted).toBe(true);
  });
});

describe("vote integrity and approval hardening", () => {
  it("caps votes per IP hash per proposal", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.80" },
      body: JSON.stringify({ title: "IP 상한 후보" }),
    });
    const id = created.json?.proposal.id as string;
    const ip = "203.0.113.80";
    for (let i = 0; i < VOTES_PER_IP_PER_PROPOSAL; i += 1) {
      const jar: Jar = {};
      const voted = await call(
        `/api/proposals/${id}/vote`,
        { method: "POST", body: "{}", headers: { "CF-Connecting-IP": ip } },
        jar,
      );
      expect(voted.status).toBe(200);
      expect(voted.json?.voted).toBe(true);
    }
    const blocked = await call(
      `/api/proposals/${id}/vote`,
      { method: "POST", body: "{}", headers: { "CF-Connecting-IP": ip } },
      {},
    );
    expect(blocked.status).toBe(429);
    expect(blocked.json?.code).toBe("vote_ip_cap");
    const home = await call("/api/home");
    const row = (home.json?.proposals as { id: string; voteCount: number }[]).find((item) => item.id === id);
    expect(row?.voteCount).toBe(VOTES_PER_IP_PER_PROPOSAL);
  });

  it("applies rate limits atomically under parallel requests", async () => {
    const actor = "parallel-actor-hash";
    const rules = [{ sinceIso: new Date(Date.now() - 60_000).toISOString(), max: 5 }];
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => consumeRateLimit(env.DB, "vote", actor, rules)),
    );
    const ok = results.filter((item) => item.status === "fulfilled").length;
    const limited = results.filter(
      (item) => item.status === "rejected" && (item.reason as { code?: string })?.code === "rate_limited",
    ).length;
    expect(ok).toBe(5);
    expect(limited).toBe(15);
  });

  it("keeps pending proposals in the approval queue even with report pressure", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.81" },
      body: JSON.stringify({ title: "대기 신고 후보" }),
    });
    expect(created.json?.pending).toBe(true);
    const id = created.json?.proposal.id as string;
    const db = getDb(env.DB);
    const { reports } = await import("../worker/db/schema");
    for (let i = 0; i < 4; i += 1) {
      await db.insert(reports).values({
        proposalId: id,
        reporterHash: `reporter-${i}`,
        ipHash: `ip-report-${i}`,
        createdAt: new Date().toISOString(),
      });
    }
    await db.update(proposals).set({ reportCount: 4 }).where(eq(proposals.id, id));
    // Public report API must not reveal pending; auto-hide must not flip pending → blinded.
    const publicReport = await call(`/api/proposals/${id}/report`, { method: "POST", body: "{}" }, {});
    expect(publicReport.status).toBe(404);
    const row = (await db.select().from(proposals).where(eq(proposals.id, id)))[0];
    expect(row?.status).toBe("pending");
    const overview = await call("/api/admin/overview");
    expect((overview.json?.proposals as { id: string; status: string }[]).some((item) => item.id === id && item.status === "pending")).toBe(
      true,
    );
  });

  it("refuses restore for pending and never-approved proposals", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.82" },
      body: JSON.stringify({ title: "복구 거부 후보" }),
    });
    const id = created.json?.proposal.id as string;
    const pendingRestore = await call(`/api/admin/proposals/${id}/restore`, { method: "POST", body: "{}" });
    expect(pendingRestore.status).toBe(409);
    expect(pendingRestore.json?.code).toBe("restore_pending");

    await call(`/api/admin/proposals/${id}/reject`, { method: "POST", body: "{}" });
    await expect(restoreProposal(env, id)).rejects.toMatchObject({ code: "restore_unapproved" });
  });

  it("restores legacy blinded rows after approved_at backfill, but not pending", async () => {
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.84" },
      body: JSON.stringify({ title: "레거시 가림 복구 후보" }),
    });
    const legacyId = created.json?.proposal.id as string;
    const db = getDb(env.DB);
    await db.update(proposals).set({ approvedAt: null, status: "blinded" }).where(eq(proposals.id, legacyId));
    await expect(restoreProposal(env, legacyId)).rejects.toMatchObject({ code: "restore_unapproved" });

    await env.DB.prepare(
      "UPDATE proposals SET approved_at = created_at WHERE approved_at IS NULL AND status <> 'pending'",
    ).run();
    const restored = await restoreProposal(env, legacyId);
    expect(restored.status).toBe("voting");
    expect(restored.id).toBe(legacyId);

    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const pending = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.85" },
      body: JSON.stringify({ title: "백필 제외 대기 후보" }),
    });
    const pendingId = pending.json?.proposal.id as string;
    await env.DB.prepare(
      "UPDATE proposals SET approved_at = created_at WHERE approved_at IS NULL AND status <> 'pending'",
    ).run();
    const pendingRow = (await db.select().from(proposals).where(eq(proposals.id, pendingId)))[0];
    expect(pendingRow?.approvedAt).toBeNull();
    await expect(restoreProposal(env, pendingId)).rejects.toMatchObject({ code: "restore_pending" });
  });

  it("returns identical 404 for pending and missing proposals on public vote/report", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.83" },
      body: JSON.stringify({ title: "존재 확인 후보" }),
    });
    const id = created.json?.proposal.id as string;
    const missingVote = await call("/api/proposals/no-such-id/vote", { method: "POST", body: "{}" }, {});
    const pendingVote = await call(`/api/proposals/${id}/vote`, { method: "POST", body: "{}" }, {});
    expect(pendingVote.status).toBe(404);
    expect(pendingVote.json).toEqual(missingVote.json);
    const missingReport = await call("/api/proposals/no-such-id/report", { method: "POST", body: "{}" }, {});
    const pendingReport = await call(`/api/proposals/${id}/report`, { method: "POST", body: "{}" }, {});
    expect(pendingReport.status).toBe(404);
    expect(pendingReport.json).toEqual(missingReport.json);
  });

  it("exposes requireApproval on the public home API in both modes", async () => {
    const off = await call("/api/home");
    expect(off.status).toBe(200);
    expect(off.json?.settings.requireApproval).toBe(false);

    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const on = await call("/api/home");
    expect(on.status).toBe(200);
    expect(on.json?.settings.requireApproval).toBe(true);
  });

  it("returns an owner token and serves owner-only mine view with 404 parity", async () => {
    await call("/api/admin/settings", { method: "POST", body: JSON.stringify({ requireApproval: true }) });
    const created = await call("/api/proposals", {
      method: "POST",
      headers: { "CF-Connecting-IP": "198.51.100.91" },
      body: JSON.stringify({ title: "내 제안 확인 후보" }),
    });
    expect(created.status).toBe(201);
    expect(created.json?.pending).toBe(true);
    const id = created.json?.proposal.id as string;
    const ownerToken = created.json?.ownerToken as string;
    expect(typeof ownerToken).toBe("string");
    expect(ownerToken.length).toBeGreaterThan(20);
    const row = (await getDb(env.DB).select().from(proposals).where(eq(proposals.id, id)))[0];
    expect(row?.ownerTokenHash).toBeTruthy();
    expect(row?.ownerTokenHash).not.toBe(ownerToken);

    const mine = await call(`/api/proposals/${id}/mine`, {
      headers: { "X-Proposal-Owner-Token": ownerToken },
    });
    expect(mine.status).toBe(200);
    expect(mine.json?.proposal).toEqual({ id, title: "내 제안 확인 후보", status: "pending" });

    const missing = await call("/api/proposals/no-such-owner/mine", {
      headers: { "X-Proposal-Owner-Token": ownerToken },
    });
    const wrong = await call(`/api/proposals/${id}/mine`, {
      headers: { "X-Proposal-Owner-Token": "wrong-token" },
    });
    const bare = await call(`/api/proposals/${id}/mine`);
    expect(missing.status).toBe(404);
    expect(wrong.status).toBe(404);
    expect(bare.status).toBe(404);
    expect(wrong.json).toEqual(missing.json);
    expect(bare.json).toEqual(missing.json);
  });

  it("lists close-margin weeks in the operator tie queue and requires a public reason", async () => {
    const db = getDb(env.DB);
    await db.insert(weeks).values({
      id: "2027-01-25",
      label: "1/23–1/29",
      startsAt: "2027-01-23T15:00:00.000Z",
      voteDeadlineAt: "2027-01-29T14:59:59.000Z",
      shipsAt: "2027-02-04T12:00:00.000Z",
      carryProcessed: 0,
      finalized: 0,
    });
    await db.insert(proposals).values([
      {
        id: "margin-a",
        weekId: "2027-01-25",
        title: "근접 A",
        titleNorm: "근접 A",
        detail: "",
        proposerName: "가",
        status: "voting",
        voteCount: 5,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-25T01:00:00.000Z",
      },
      {
        id: "margin-b",
        weekId: "2027-01-25",
        title: "근접 B",
        titleNorm: "근접 B",
        detail: "",
        proposerName: "나",
        status: "voting",
        voteCount: 3,
        carryCount: 0,
        reportCount: 0,
        createdAt: "2027-01-25T02:00:00.000Z",
      },
    ]);

    const overview = await call("/api/admin/overview");
    const pending = overview.json?.pendingTies as { weekId: string; candidates: { id: string }[] }[];
    const tie = pending.find((item) => item.weekId === "2027-01-25");
    expect(tie?.candidates.map((item) => item.id).sort()).toEqual(["margin-a", "margin-b"]);

    const denied = await call("/api/admin/proposals/margin-a/winner", { method: "POST", body: "{}" });
    expect(denied.status).toBe(400);
    expect(denied.json?.code).toBe("reason_required");

    const picked = await call("/api/admin/proposals/margin-a/winner", {
      method: "POST",
      body: JSON.stringify({ pickReason: "주제가 더 맞아요" }),
    });
    expect(picked.status).toBe(200);
    expect((await db.select().from(proposals).where(eq(proposals.id, "margin-a")))[0]?.pickReason).toBe("주제가 더 맞아요");
    expect((await db.select().from(weeks).where(eq(weeks.id, "2027-01-25")))[0]?.carryProcessed).toBe(1);
  });

  it("sets Cache-Control no-store on admin API responses", async () => {
    const response = await app.request("http://127.0.0.1/api/admin/overview", {}, env);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
