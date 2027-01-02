import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FEATURE_KV_MAX_KEYS,
  FEATURE_KV_VALUE_MAX_BYTES,
  LLM_DAILY_CALL_CAP,
  PIXEL_PET_FEATURE_ID,
  filterOffFeatures,
  isGlobalPixelPetVisible,
} from "../shared/featureKit";
import { CONTACT, FOOTER_PRIVACY } from "../shared/copy";
import app from "../worker/app";
import type { MakeItPlzEnv } from "../worker/env";
import { assertLlmAllowed } from "../worker/features/llm";
import { kvIncrement, kvPut } from "../worker/features/kv";
import { createSettingsCache } from "../worker/features/settings";
import { prepareDb } from "../worker/services";
import { createD1 } from "./d1";

interface Jar {
  cookie?: string;
}

let env: MakeItPlzEnv;
let sqlite: DatabaseSync;

const POST_LAUNCH_NOW = new Date("2027-02-10T03:00:00.000Z");

function applyCoreMigrations(db: DatabaseSync, withSpend = true): void {
  db.exec(readFileSync("migrations/0001_init.sql", "utf8"));
  db.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
  db.exec(readFileSync("migrations/0003_moderation_guestbook.sql", "utf8"));
  db.exec(readFileSync("migrations/0005_vote_integrity.sql", "utf8"));
  db.exec(readFileSync("migrations/0006_owner_token_pick_reason.sql", "utf8"));
  if (withSpend) db.exec(readFileSync("migrations/0007_feature_kv.sql", "utf8"));
  db.exec(`INSERT INTO settings ("key", value) VALUES
    ('writes_frozen', '0'),
    ('require_approval', '0'),
    ('candidates_seeded', '1');`);
}

beforeEach(async () => {
  vi.useFakeTimers({ now: POST_LAUNCH_NOW, toFake: ["Date"] });
  sqlite = new DatabaseSync(":memory:");
  applyCoreMigrations(sqlite, true);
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
  let json: Record<string, any> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, any>) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

describe("feature kit — migrations", () => {
  it("does not rename feature_kv columns", () => {
    for (const name of readdirSync("migrations")) {
      const sql = readFileSync(`migrations/${name}`, "utf8");
      expect(sql.toUpperCase()).not.toMatch(/RENAME\s+COLUMN/);
    }
    const init = readFileSync("migrations/0001_init.sql", "utf8");
    expect(init).toMatch(/value_json/);
    const cols = sqlite.prepare("PRAGMA table_info(feature_kv)").all() as { name: string }[];
    expect(cols.map((col) => col.name)).toContain("value_json");
    expect(cols.map((col) => col.name)).not.toContain("value");
  });
});

describe("feature kit — feature_kv", () => {
  it("rejects values over the size cap", async () => {
    const huge = "x".repeat(FEATURE_KV_VALUE_MAX_BYTES + 1);
    await expect(kvPut(env.DB, "_template", "big", huge)).rejects.toMatchObject({
      status: 413,
      code: "kv_too_large",
    });
  });

  it("enforces per-feature key count cap", async () => {
    for (let i = 0; i < FEATURE_KV_MAX_KEYS; i++) {
      await kvPut(env.DB, "_template", `k${i}`, "1");
    }
    await expect(kvPut(env.DB, "_template", "overflow", "1")).rejects.toMatchObject({
      status: 409,
      code: "kv_key_limit",
    });
    await expect(kvPut(env.DB, "_template", "k0", "2")).resolves.toBe("2");
  });

  it("increments atomically under parallel requests", async () => {
    const results = await Promise.all(Array.from({ length: 40 }, () => kvIncrement(env.DB, "_template", "hits")));
    expect(new Set(results).size).toBe(40);
    expect(Math.max(...results)).toBe(40);
    const row = sqlite.prepare("SELECT value_json FROM feature_kv WHERE feature_id=? AND key=?").get("_template", "hits") as {
      value_json: string;
    };
    expect(row.value_json).toBe("40");
  });

  it("rejects increment on non-numeric stored text without overwriting", async () => {
    await kvPut(env.DB, "_template", "note", "hello");
    await expect(kvIncrement(env.DB, "_template", "note")).rejects.toMatchObject({
      status: 409,
      code: "kv_not_numeric",
    });
    const row = sqlite.prepare("SELECT value_json FROM feature_kv WHERE feature_id=? AND key=?").get("_template", "note") as {
      value_json: string;
    };
    expect(row.value_json).toBe("hello");
  });
});

describe("feature kit — routes", () => {
  it("returns 404 for unknown feature ids", async () => {
    const res = await call("/api/f/not-a-feature/kv/x");
    expect(res.status).toBe(404);
    expect(res.json?.code).toBe("not_found");
  });

  it("hides _template from the public API in production", async () => {
    const prod = { ...env, ENVIRONMENT: "production" };
    const res = await call("/api/f/_template/kv/demo_counter", {}, {}, prod);
    expect(res.status).toBe(404);
  });

  it("hides _template when ENVIRONMENT is missing or unknown", async () => {
    const unset = { ...env, ENVIRONMENT: undefined };
    const unknown = { ...env, ENVIRONMENT: "staging" };
    expect((await call("/api/f/_template/kv/demo_counter", {}, {}, unset)).status).toBe(404);
    expect((await call("/api/f/_template/kv/demo_counter", {}, {}, unknown)).status).toBe(404);
  });

  it("keeps kill-switch setting and admin_audit in one D1 batch", async () => {
    const base = env.DB;
    let batches = 0;
    env.DB = {
      prepare: (sql: string) => base.prepare(sql),
      batch: async (statements: unknown[]) => {
        batches += 1;
        if (batches === 1) throw new Error("simulated kill-switch batch failure");
        return base.batch(statements as never);
      },
      exec: (sql: string) => base.exec(sql),
    } as unknown as D1Database;

    const failed = await call("/api/admin/features/_template", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    expect(failed.status).toBe(500);
    expect(sqlite.prepare("SELECT value FROM settings WHERE key=?").get("feature_off:_template")).toBeUndefined();
    expect(sqlite.prepare("SELECT count(*) AS n FROM admin_audit WHERE action=?").get("feature_off")).toEqual({
      n: 0,
    });

    env.DB = base;
    const ok = await call("/api/admin/features/_template", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    expect(ok.status).toBe(200);
    expect(sqlite.prepare("SELECT value FROM settings WHERE key=?").get("feature_off:_template")).toEqual({
      value: "1",
    });
    expect(sqlite.prepare("SELECT count(*) AS n FROM admin_audit WHERE action=?").get("feature_off")).toEqual({
      n: 1,
    });
  });

  it("does not consume the global write cap when the feature bucket is already full", async () => {
    const nowIso = new Date().toISOString();
    const probe = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect([200, 429]).toContain(probe.status);
    const actors = sqlite.prepare("SELECT DISTINCT actor_hash FROM rate_limits WHERE action=?").all("f:_template") as {
      actor_hash: string;
    }[];
    const actor = actors[0]?.actor_hash;
    expect(actor).toBeTruthy();
    sqlite.prepare("DELETE FROM rate_limits WHERE action IN (?, ?)").run("f:_template", "f:global");
    for (let i = 0; i < 40; i++) {
      sqlite.prepare("INSERT INTO rate_limits (action, actor_hash, created_at) VALUES (?, ?, ?)").run(
        "f:_template",
        actor,
        nowIso,
      );
    }
    const limited = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(limited.status).toBe(429);
    expect(
      sqlite.prepare("SELECT count(*) AS n FROM rate_limits WHERE action=? AND actor_hash=?").get("f:global", actor),
    ).toEqual({ n: 0 });
  });

  it("returns 410 when the feature kill switch is on", async () => {
    const toggled = await call("/api/admin/features/_template", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    expect(toggled.status).toBe(200);
    expect(toggled.json?.off).toBe(true);

    const audit = sqlite.prepare("SELECT action, target_id, detail FROM admin_audit WHERE action=?").get("feature_off") as {
      action: string;
      target_id: string;
      detail: string;
    };
    expect(audit).toMatchObject({ action: "feature_off", target_id: "_template", detail: "off" });

    const status = await call("/api/f/status");
    expect(status.status).toBe(200);
    expect(status.json?.off).toContain("_template");

    const blocked = await call("/api/f/_template/kv/demo_counter");
    expect(blocked.status).toBe(410);
    expect(blocked.json?.code).toBe("feature_off");
  });

  it("guards the guestbook API with the same kill switch", async () => {
    await call("/api/admin/features/w00-guestbook", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    const listed = await call("/api/guestbook");
    expect(listed.status).toBe(410);
    const posted = await call("/api/guestbook", {
      method: "POST",
      body: JSON.stringify({ nickname: "테스터", message: "안녕" }),
    });
    expect(posted.status).toBe(410);
  });

  it("rejects unknown keys and non-+1 increments", async () => {
    const unknown = await call("/api/f/_template/kv/not_declared");
    expect(unknown.status).toBe(400);
    expect(unknown.json?.code).toBe("kv_unknown_key");

    const setDenied = await call("/api/f/_template/kv/demo_counter", {
      method: "PUT",
      body: JSON.stringify({ value: "9" }),
    });
    expect(setDenied.status).toBe(400);

    const badDelta = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({ delta: 2 }),
    });
    expect(badDelta.status).toBe(400);
  });

  it("rate-limits writes per feature bucket f:<id>", async () => {
    const nowIso = new Date().toISOString();
    const probe = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect([200, 429]).toContain(probe.status);

    const actors = sqlite.prepare("SELECT DISTINCT actor_hash FROM rate_limits WHERE action=?").all("f:_template") as {
      actor_hash: string;
    }[];
    const actor = actors[0]?.actor_hash;
    expect(actor).toBeTruthy();
    sqlite.prepare("DELETE FROM rate_limits WHERE action=?").run("f:_template");
    for (let i = 0; i < 40; i++) {
      sqlite.prepare("INSERT INTO rate_limits (action, actor_hash, created_at) VALUES (?, ?, ?)").run(
        "f:_template",
        actor,
        nowIso,
      );
    }
    const limited = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(limited.status).toBe(429);
    expect(limited.json?.code).toBe("rate_limited");
  });

  it("increments through the HTTP API by +1", async () => {
    const first = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(first.status).toBe(200);
    expect(first.json?.value).toBe(1);
    const second = await call("/api/f/_template/kv/demo_counter/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(second.status).toBe(200);
    expect(second.json?.value).toBe(2);
  });

  it("lets admin turn off a round-1 feature", async () => {
    const toggled = await call("/api/admin/features/w00-pomodoro", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    expect(toggled.status).toBe(200);
    const status = await call("/api/f/status");
    expect(status.json?.off).toContain("w00-pomodoro");
  });
});

describe("feature kit — client hide + LLM guard", () => {
  it("hides kill-switched features from the gallery list helper", () => {
    const catalog = [{ id: "w00-pomodoro" }, { id: "w00-pixel-pet" }, { id: "w00-guestbook" }];
    const visible = filterOffFeatures(catalog, ["w00-pixel-pet"]);
    expect(visible.map((item) => item.id)).toEqual(["w00-pomodoro", "w00-guestbook"]);
  });

  it("hides the global pixel pet when status is loading, failed, or off", () => {
    expect(
      isGlobalPixelPetVisible({ status: "loading", offIds: [], labOn: true, safe: false }),
    ).toBe(false);
    expect(
      isGlobalPixelPetVisible({ status: "error", offIds: [], labOn: true, safe: false }),
    ).toBe(false);
    expect(
      isGlobalPixelPetVisible({
        status: "ok",
        offIds: [PIXEL_PET_FEATURE_ID],
        labOn: true,
        safe: false,
      }),
    ).toBe(false);
    expect(
      isGlobalPixelPetVisible({ status: "ok", offIds: [], labOn: true, safe: false }),
    ).toBe(true);
    expect(
      isGlobalPixelPetVisible({ status: "ok", offIds: [], labOn: false, safe: false }),
    ).toBe(false);
    expect(
      isGlobalPixelPetVisible({ status: "ok", offIds: [], labOn: true, safe: true }),
    ).toBe(false);
  });

  it("labels contact profile links without DM wording", () => {
    expect(CONTACT.xDm.label).toBe("X @makeitplzsite");
    expect(CONTACT.threadsDm.label).toBe("Threads @makeitplzsite");
    expect(CONTACT.xDm.label).not.toMatch(/\bDM\b/);
    expect(CONTACT.threadsDm.label).not.toMatch(/\bDM\b/);
    expect(CONTACT.xDm.href).toBe("https://x.com/makeitplzsite");
    expect(CONTACT.threadsDm.href).toBe("https://www.threads.net/@makeitplzsite");
    expect(CONTACT.kind).toBe("email");
    expect(CONTACT.href).toBe("mailto:makeitplzsite@gmail.com");
    expect(CONTACT.deletionLabel).toBe("makeitplzsite@gmail.com");
  });

  it("keeps footer privacy copy and groups phrases that must not break", () => {
    expect(FOOTER_PRIVACY.storage).toBe(
      `${FOOTER_PRIVACY.storageLead} ${FOOTER_PRIVACY.cookieList}${FOOTER_PRIVACY.storageTrail}`,
    );
    expect(FOOTER_PRIVACY.cookieList).toBe("제안·방명록·투표 쿠키");
    expect(FOOTER_PRIVACY.deletion).toBe("삭제·정정 요청은");
  });

  it("blocks LLM calls when monthly budget is 0 (default)", async () => {
    await expect(
      assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache()),
    ).rejects.toMatchObject({ status: 403, code: "llm_budget" });
  });

  it("enforces a global LLM daily cap across features and actors", async () => {
    sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("llm_monthly_budget", "1000");
    sqlite
      .prepare("INSERT INTO llm_spend (bucket, call_count, updated_at) VALUES (?, ?, ?)")
      .run("day:2027-02-10", LLM_DAILY_CALL_CAP, new Date().toISOString());
    await expect(
      assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "other-actor", createSettingsCache()),
    ).rejects.toMatchObject({ status: 429, code: "llm_cap" });
  });

  it("still blocks LLM when budget is set but kill switch is on", async () => {
    sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("llm_monthly_budget", "10");
    sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("feature_off:_template", "1");
    await expect(
      assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache()),
    ).rejects.toMatchObject({ status: 410, code: "feature_off" });
  });
});

describe("feature kit — without migration 0007", () => {
  it("keeps core routes healthy and KV working on the 0001 table", async () => {
    const bare = new DatabaseSync(":memory:");
    applyCoreMigrations(bare, false);
    const bareEnv: MakeItPlzEnv = {
      DB: createD1(bare),
      ENVIRONMENT: "development",
      ADMIN_DEV_BYPASS: "1",
      IP_HASH_SALT: "test-salt",
    };
    await prepareDb(bareEnv);

    const home = await call("/api/home", {}, {}, bareEnv);
    expect(home.status).toBe(200);
    const guestbook = await call("/api/guestbook", {}, {}, bareEnv);
    expect(guestbook.status).toBe(200);

    const inc = await call(
      "/api/f/_template/kv/demo_counter/increment",
      { method: "POST", body: JSON.stringify({}) },
      {},
      bareEnv,
    );
    expect(inc.status).toBe(200);
    expect(inc.json?.value).toBe(1);

    bare.exec("ALTER TABLE feature_kv RENAME COLUMN value_json TO value");
    const broken = await call("/api/f/_template/kv/demo_counter", {}, {}, bareEnv);
    expect(broken.status).toBe(503);
    const homeAfter = await call("/api/home", {}, {}, bareEnv);
    expect(homeAfter.status).toBe(200);

    bare.exec(`INSERT INTO settings ("key", value) VALUES ('llm_monthly_budget', '10')`);
    await expect(
      assertLlmAllowed({ ...bareEnv, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache()),
    ).rejects.toMatchObject({ status: 503, code: "llm_unavailable" });
  });
});
