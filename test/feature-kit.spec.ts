import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FEATURE_KV_MAX_KEYS, FEATURE_KV_VALUE_MAX_BYTES, filterOffFeatures } from "../shared/featureKit";
import app from "../worker/app";
import type { MakeItPlzEnv } from "../worker/env";
import { assertLlmAllowed } from "../worker/features/llm";
import { kvIncrement, kvPut } from "../worker/features/kv";
import { createSettingsCache } from "../worker/features/settings";
import { HttpError } from "../worker/http";
import { prepareDb } from "../worker/services";
import { createD1 } from "./d1";

interface Jar {
  cookie?: string;
}

let env: MakeItPlzEnv;
let sqlite: DatabaseSync;

const POST_LAUNCH_NOW = new Date("2027-02-10T03:00:00.000Z");

beforeEach(async () => {
  vi.useFakeTimers({ now: POST_LAUNCH_NOW, toFake: ["Date"] });
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_init.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0002_indexes.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0003_moderation_guestbook.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0005_vote_integrity.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0006_owner_token_pick_reason.sql", "utf8"));
  sqlite.exec(readFileSync("migrations/0007_feature_kv.sql", "utf8"));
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
    // Updating an existing key still works at the cap.
    await expect(kvPut(env.DB, "_template", "k0", "2")).resolves.toBe("2");
  });

  it("increments atomically under parallel requests", async () => {
    const results = await Promise.all(
      Array.from({ length: 40 }, () => kvIncrement(env.DB, "_template", "hits", 1)),
    );
    expect(new Set(results).size).toBe(40);
    expect(Math.max(...results)).toBe(40);
    const row = sqlite.prepare("SELECT value FROM feature_kv WHERE feature_id=? AND key=?").get("_template", "hits") as {
      value: string;
    };
    expect(row.value).toBe("40");
  });
});

describe("feature kit — routes", () => {
  it("returns 404 for unknown feature ids", async () => {
    const res = await call("/api/f/not-a-feature/kv/x");
    expect(res.status).toBe(404);
    expect(res.json?.code).toBe("not_found");
  });

  it("returns 410 when the feature kill switch is on", async () => {
    const toggled = await call("/api/admin/features/_template", {
      method: "POST",
      body: JSON.stringify({ off: true }),
    });
    expect(toggled.status).toBe(200);
    expect(toggled.json?.off).toBe(true);

    const status = await call("/api/f/status");
    expect(status.status).toBe(200);
    expect(status.json?.off).toContain("_template");

    const blocked = await call("/api/f/_template/kv/demo_counter");
    expect(blocked.status).toBe(410);
    expect(blocked.json?.code).toBe("feature_off");
    expect(String(blocked.json?.error ?? "")).toMatch(/쉬고/);
  });

  it("rate-limits writes per feature bucket f:<id>", async () => {
    const nowIso = new Date().toISOString();
    for (let i = 0; i < 40; i++) {
      sqlite.prepare("INSERT INTO rate_limits (action, actor_hash, created_at) VALUES (?, ?, ?)").run(
        "f:_template",
        // ipHash of local in tests — identity.ipHash; use a wildcard fill via many actors then hit with API
        "preload",
        nowIso,
      );
    }
    // Fill the real actor hash by hammering until 429 with a lowered approach:
    // Directly insert enough rows for the hashed IP used by call().
    const probe = await call("/api/f/_template/kv/rate/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect([200, 429]).toContain(probe.status);

    // Seed 40 hits for whatever actor the first successful/attempted call used.
    const actors = sqlite.prepare("SELECT DISTINCT actor_hash FROM rate_limits WHERE action=?").all("f:_template") as {
      actor_hash: string;
    }[];
    const actor = actors.find((row) => row.actor_hash !== "preload")?.actor_hash;
    expect(actor).toBeTruthy();
    sqlite.prepare("DELETE FROM rate_limits WHERE action=?").run("f:_template");
    for (let i = 0; i < 40; i++) {
      sqlite.prepare("INSERT INTO rate_limits (action, actor_hash, created_at) VALUES (?, ?, ?)").run(
        "f:_template",
        actor,
        nowIso,
      );
    }
    const limited = await call("/api/f/_template/kv/rate/increment", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(limited.status).toBe(429);
    expect(limited.json?.code).toBe("rate_limited");
  });

  it("increments through the HTTP API", async () => {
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
});

describe("feature kit — client hide + LLM guard", () => {
  it("hides kill-switched features from the gallery list helper", () => {
    const catalog = [{ id: "w00-pomodoro" }, { id: "w00-pixel-pet" }, { id: "w00-guestbook" }];
    const visible = filterOffFeatures(catalog, ["w00-pixel-pet"]);
    expect(visible.map((item) => item.id)).toEqual(["w00-pomodoro", "w00-guestbook"]);
  });

  it("blocks LLM calls when monthly budget is 0 (default)", async () => {
    await expect(
      assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache()),
    ).rejects.toBeInstanceOf(HttpError);
    try {
      await assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache());
    } catch (error) {
      expect(error).toMatchObject({ status: 403, code: "llm_budget" });
    }
  });

  it("still blocks LLM when budget is set but kill switch is on", async () => {
    sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("llm_monthly_budget", "10");
    sqlite.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("feature_off:_template", "1");
    await expect(
      assertLlmAllowed({ ...env, LLM_API_KEY: "sk-test" }, "_template", "actor", createSettingsCache()),
    ).rejects.toMatchObject({ status: 410, code: "feature_off" });
  });
});
