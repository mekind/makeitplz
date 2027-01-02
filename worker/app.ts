import { Hono } from "hono";
import { DEFAULT_OG_IMAGE_PATH } from "../shared/copy";
import { parseReferralChannel } from "../shared/referral";
import { isImpossibleReason } from "../shared/types";
import { adminAccess } from "./access";
import { clientIp, ensureVoter, ipHash } from "./identity";
import { HttpError, readJson, stringField, StepError, withStep, type AppContext, type AppEnv } from "./http";
import { consumeRateLimit } from "./rate";
import { recordVoteFailure, voteFailureKind } from "./opsCounters";
import { listReferralStats, recordReferralVisit } from "./referral";
import {
  adminOverview,
  approveGuestbook,
  approveProposal,
  assertWritesOpen,
  blindProposal,
  createGuestbook,
  createProposal,
  guestbookRateRules,
  listGuestbook,
  listHall,
  listHome,
  markImpossible,
  markShipped,
  markWinner,
  OWNER_TOKEN_HEADER,
  prepareDb,
  proposalRateRules,
  readOwnedProposal,
  rejectGuestbook,
  rejectProposal,
  reportProposal,
  reportRateRules,
  restoreProposal,
  setGuestbookHidden,
  toggleVote,
  updateSettings,
  voteRateRules,
  voterProposalIds,
} from "./services";
import { cleanLine } from "./text";
import { verifyTurnstile } from "./turnstile";
import { escapeXml, renderShareSvg } from "./og";
import { getDb } from "./db/client";
import { eq } from "drizzle-orm";
import { adminAudit, proposals } from "./db/schema";
import { GUESTBOOK_FEATURE_ID, isSwitchFeatureId } from "../shared/featureKit";
import featureRoutes, { listFeatureOffIds, setFeatureOff } from "./features";
import { assertFeatureEnabled, createSettingsCache } from "./features/settings";

async function auditRollover(env: { DB: D1Database }): Promise<void> {
  await getDb(env.DB).insert(adminAudit).values({
    action: "rollover",
    targetId: null,
    detail: "seed and week rollover",
    createdAt: new Date().toISOString(),
  });
}

const app = new Hono<AppEnv>();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message, code: err.code }, err.status);
  if (err instanceof StepError) {
    return c.json({ error: "잠시 문제가 생겼어요.", code: "internal", step: err.step }, 500);
  }
  console.error(
    JSON.stringify({
      level: "error",
      step: "unhandled",
      name: err instanceof Error ? err.name : "Error",
      message: err instanceof Error ? err.message : String(err),
    }),
  );
  return c.json({ error: "잠시 문제가 생겼어요.", code: "internal" }, 500);
});

app.notFound((c) => c.json({ error: "없는 주소예요.", code: "not_found" }, 404));

app.use("*", async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") {
    await next();
    return;
  }
  // /api/ref handles writes_frozen itself (always 204, never blocks the page).
  if (
    !c.req.path.startsWith("/api/") ||
    c.req.path.startsWith("/api/admin") ||
    c.req.path === "/api/ref" ||
    c.req.path === "/api/events"
  ) {
    await next();
    return;
  }
  await assertWritesOpen(c.env);
  await next();
});

app.use("/api/admin/*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!(await adminAccess(c)).ok) throw new HttpError(401, "관리자만 열 수 있어요.", "unauthorized");
  await next();
});

const READ_TTL_SECONDS = 20;

async function cachedRead(c: { req: { url: string }; env: { ENVIRONMENT?: string }; executionCtx: { waitUntil: (promise: Promise<unknown>) => void } }, load: () => Promise<unknown>) {
  const fresh = async () => {
    const data = await load();
    return new Response(JSON.stringify(data), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": c.env.ENVIRONMENT === "production" ? `public, max-age=${READ_TTL_SECONDS}` : "no-store",
      },
    });
  };
  if (c.env.ENVIRONMENT !== "production" || typeof caches === "undefined") return fresh();
  const cache = caches.default;
  const key = new Request(c.req.url, { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await fresh();
  const copy = response.clone();
  try {
    c.executionCtx.waitUntil(cache.put(key, copy));
  } catch {
    await cache.put(key, copy);
  }
  return response;
}

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/home", async (c) => {
  const sort = c.req.query("sort") === "new" ? "new" : "votes";
  return cachedRead(c, () => listHome(c.env, sort));
});

app.get("/api/me", async (c) => {
  const voterHash = await ensureVoter(c);
  c.header("Cache-Control", "no-store");
  return c.json({ votes: await voterProposalIds(c.env, voterHash) });
});

app.get("/api/hall", async (c) => cachedRead(c, async () => ({ entries: await listHall(c.env) })));

app.use("/api/guestbook", async (c, next) => {
  await assertFeatureEnabled(c.env, createSettingsCache(), GUESTBOOK_FEATURE_ID);
  await next();
});
app.use("/api/guestbook/*", async (c, next) => {
  await assertFeatureEnabled(c.env, createSettingsCache(), GUESTBOOK_FEATURE_ID);
  await next();
});

app.get("/api/guestbook", async (c) => cachedRead(c, async () => ({ entries: await listGuestbook(c.env, false) })));

/** Weekly feature kit: /api/f/status and /api/f/:feature/* */
app.route("/api/f", featureRoutes);

/** Fire-and-forget referral ping. Always 204; never slows or breaks the page. */
app.post("/api/ref", async (c) => {
  try {
    const body = await readJson(c).catch(() => ({} as Record<string, unknown>));
    const raw = typeof body.ref === "string" ? body.ref : c.req.query("ref");
    const channel = parseReferralChannel(raw) ?? "direct";
    await recordReferralVisit(c.env, channel);
  } catch {
    // ignore — counting must not surface errors
  }
  return c.body(null, 204);
});

const EVENT_BODY_LIMIT = 200;

function rejectEventBody(): never {
  throw new HttpError(400, "본문 형식을 확인해 주세요.", "invalid");
}

/** Reject oversized event bodies before buffering them. A missing or false Content-Length still stops at 201 bytes. */
async function readEventBody(c: AppContext): Promise<string> {
  const header = c.req.header("content-length");
  if (header !== undefined) {
    const length = Number(header);
    if (Number.isFinite(length) && length > EVENT_BODY_LIMIT) rejectEventBody();
  }
  const stream = c.req.raw.body;
  if (!stream) return "";
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > EVENT_BODY_LIMIT) {
      await reader.cancel();
      rejectEventBody();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Client-only vote network failures. No Turnstile. Invalid bodies write nothing. */
app.post("/api/events", async (c) => {
  const raw = await readEventBody(c);
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    throw new HttpError(400, "본문 형식을 확인해 주세요.", "invalid");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "본문 형식을 확인해 주세요.", "invalid");
  }
  const kind = (body as { kind?: unknown }).kind;
  if (kind !== "vote_network") {
    throw new HttpError(400, "본문 형식을 확인해 주세요.", "invalid");
  }
  await recordVoteFailure(c.env, "vote_network");
  return c.body(null, 204);
});

// TODO: SVG OG is unused by share crawlers (X/KakaoTalk need PNG). Share pages use DEFAULT_OG_IMAGE_PATH (/og/og-light-v2.png).
app.get("/api/og/:id", async (c) => {
  const rows = await getDb(c.env.DB)
    .select()
    .from(proposals)
    .where(eq(proposals.id, c.req.param("id")))
    .limit(1);
  const row = rows[0];
  if (!row || row.status === "blinded" || row.status === "pending") {
    return c.text("not found", 404);
  }
  return new Response(renderShareSvg(row.title, row.proposerName), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
});

app.post("/api/proposals", async (c) => {
  const body = await readJson(c);
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  const title = cleanLine(stringField(body, "title"), {
    min: 2,
    max: 40,
    empty: "이번 주에 만들고 싶은 걸 적어 주세요.",
    long: "제목은 40자 이하로 적어 주세요.",
  });
  const detail = cleanLine(stringField(body, "detail"), {
    min: 0,
    max: 140,
    empty: "",
    long: "설명은 140자 이하로 적어 주세요.",
    optional: true,
  });
  const nickname = stringField(body, "proposerName").trim();
  const proposerName = nickname
    ? cleanLine(nickname, { min: 1, max: 16, empty: "닉네임을 입력해 주세요.", long: "닉네임은 16자 이하로 적어 주세요." })
    : "익명";
  await consumeRateLimit(c.env.DB, "proposal", await ipHash(c), proposalRateRules(new Date()));
  const created = await createProposal(c.env, { title, detail, proposerName });
  return c.json(created, 201);
});

/** Owner self-view. Valid token required; otherwise identical 404 to a missing id. */
app.get("/api/proposals/:id/mine", async (c) => {
  const token = c.req.header(OWNER_TOKEN_HEADER) ?? c.req.header("X-Proposal-Owner-Token") ?? null;
  return c.json({ proposal: await readOwnedProposal(c.env, c.req.param("id"), token) });
});

async function noteVoteFailure(c: { env: AppEnv["Bindings"]; executionCtx: { waitUntil: (promise: Promise<unknown>) => void } }, code: string): Promise<void> {
  const task = recordVoteFailure(c.env, voteFailureKind(code));
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    await task;
  }
}

app.post("/api/proposals/:id/vote", async (c) => {
  try {
    const body = await readJson(c);
    await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
    const voterIp = await ipHash(c);
    await consumeRateLimit(c.env.DB, "vote", voterIp, voteRateRules(new Date()));
    const voterHash = await ensureVoter(c);
    return c.json(await toggleVote(c.env, c.req.param("id"), voterHash, voterIp));
  } catch (error) {
    if (error instanceof HttpError) {
      await noteVoteFailure(c, error.code);
    }
    throw error;
  }
});

app.post("/api/proposals/:id/report", async (c) => {
  const body = await readJson(c);
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  await consumeRateLimit(c.env.DB, "report", await ipHash(c), reportRateRules(new Date()));
  const reporterHash = await ensureVoter(c);
  return c.json(await reportProposal(c.env, c.req.param("id"), reporterHash, await ipHash(c)));
});

app.post("/api/guestbook", async (c) => {
  const body = await readJson(c);
  await verifyTurnstile(c.env, stringField(body, "turnstileToken"), clientIp(c));
  const nicknameRaw = stringField(body, "nickname").trim();
  const nickname = nicknameRaw
    ? cleanLine(nicknameRaw, { min: 1, max: 12, empty: "닉네임을 입력해 주세요.", long: "닉네임은 12자 이하로 적어 주세요." })
    : "익명";
  const message = cleanLine(stringField(body, "message"), {
    min: 1,
    max: 40,
    empty: "한 줄을 적어 주세요.",
    long: "한 줄은 40자까지예요.",
  });
  await consumeRateLimit(c.env.DB, "guestbook", await ipHash(c), guestbookRateRules(new Date()));
  return c.json({ entry: await createGuestbook(c.env, nickname, message) }, 201);
});

app.get("/api/admin/overview", async (c) => {
  const access = await adminAccess(c);
  return c.json(await adminOverview(c.env, access.devBypass));
});

/** Separate from overview so scheduled jobs keep the existing overview shape. */
app.get("/api/admin/referrals", async (c) => {
  return c.json(await listReferralStats(c.env));
});

/** Explicit admin action only — never auto-run from opening /admin. */
app.post("/api/admin/rollover", async (c) => {
  await prepareDb(c.env);
  await withStep("audit_rollover", () => auditRollover(c.env));
  return c.json({ ok: true });
});

app.post("/api/admin/proposals/:id/impossible", async (c) => {
  const body = await readJson(c);
  const reason = body.reason;
  if (!isImpossibleReason(reason)) throw new HttpError(400, "사유를 골라 주세요.", "reason_required");
  const comment = cleanLine(stringField(body, "comment"), {
    min: 2,
    max: 80,
    empty: "이유를 한 줄 적어 주세요.",
    long: "이유는 80자 이하로 적어 주세요.",
  });
  return c.json({ proposal: await markImpossible(c.env, c.req.param("id"), reason, comment) });
});

app.post("/api/admin/proposals/:id/winner", async (c) => {
  const body = await readJson(c);
  const pickReason = typeof body.pickReason === "string" ? body.pickReason : typeof body.reason === "string" ? body.reason : null;
  return c.json({ proposal: await markWinner(c.env, c.req.param("id"), { pickReason }) });
});

app.post("/api/admin/proposals/:id/ship", async (c) => {
  const body = await readJson(c);
  const raw = stringField(body, "featureId").trim();
  const featureId = raw ? raw : null;
  if (featureId && !/^[\w-]{1,64}$/.test(featureId)) {
    throw new HttpError(400, "기능 아이디 형식을 확인해 주세요.", "bad_feature");
  }
  return c.json({ proposal: await markShipped(c.env, c.req.param("id"), featureId) });
});

app.post("/api/admin/proposals/:id/restore", async (c) => {
  return c.json({ proposal: await restoreProposal(c.env, c.req.param("id")) });
});

app.post("/api/admin/proposals/:id/approve", async (c) => {
  const result = await approveProposal(c.env, c.req.param("id"));
  return c.json(result);
});

app.post("/api/admin/proposals/:id/reject", async (c) => {
  return c.json({ proposal: await rejectProposal(c.env, c.req.param("id")) });
});

app.post("/api/admin/proposals/:id/blind", async (c) => {
  return c.json({ proposal: await blindProposal(c.env, c.req.param("id")) });
});

app.post("/api/admin/guestbook/:id", async (c) => {
  const body = await readJson(c);
  if (typeof body.hidden !== "boolean") throw new HttpError(400, "숨김 여부를 알려 주세요.", "invalid");
  return c.json(await setGuestbookHidden(c.env, c.req.param("id"), body.hidden));
});

app.post("/api/admin/guestbook/:id/approve", async (c) => {
  return c.json(await approveGuestbook(c.env, c.req.param("id")));
});

app.post("/api/admin/guestbook/:id/reject", async (c) => {
  return c.json(await rejectGuestbook(c.env, c.req.param("id")));
});

app.post("/api/admin/settings", async (c) => {
  const body = await readJson(c);
  const writesFrozen = typeof body.writesFrozen === "boolean" ? body.writesFrozen : undefined;
  const requireApproval = typeof body.requireApproval === "boolean" ? body.requireApproval : undefined;
  return c.json({ settings: await updateSettings(c.env, { writesFrozen, requireApproval }) });
});

/** Kill switch for a weekly feature (`feature_off:<id>`). */
app.post("/api/admin/features/:id", async (c) => {
  const id = c.req.param("id");
  if (!isSwitchFeatureId(id)) throw new HttpError(404, "없는 기능이에요.", "not_found");
  const body = await readJson(c);
  if (typeof body.off !== "boolean") throw new HttpError(400, "on/off 여부를 알려 주세요.", "invalid");
  await setFeatureOff(c.env, id, body.off);
  return c.json({ id, off: body.off, offIds: await listFeatureOffIds(c.env) });
});

export function renderSharePage(title: string, description: string, proposalId: string, origin: string): string {
  const pageUrl = `${origin}/p/${proposalId}`;
  // Static PNG — SVG from /api/og/:id does not render in X/KakaoTalk previews.
  const image = `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  const target = `${origin}/?highlight=${encodeURIComponent(proposalId)}`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>${escapeXml(title)}</title>
<meta name="description" content="${escapeXml(description)}" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${escapeXml(title)}" />
<meta property="og:description" content="${escapeXml(description)}" />
<meta property="og:url" content="${escapeXml(pageUrl)}" />
<meta property="og:image" content="${escapeXml(image)}" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${escapeXml(image)}" />
<link rel="canonical" href="${escapeXml(target)}" />
<meta http-equiv="refresh" content="0; url=${escapeXml(target)}" />
</head>
<body>
<p><a href="${escapeXml(target)}">광장에서 이 제안 보기</a></p>
</body>
</html>`;
}

export default app;
