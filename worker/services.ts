import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { isOperatorOrigin, isOperatorProposalId } from "../shared/copy";
import {
  isImpossibleReason,
  reasonLabel,
  type AdminBuildItem,
  type ExcludedWinnerView,
  type FeatureCategory,
  type GuestbookStatus,
  type HallEntry,
  type ImpossibleReasonId,
  type PlazaBuildPhase,
  type PreviousBuildView,
  type ProposalAdmin,
  type ProposalStatus,
  type ProposalView,
  type PublicSettings,
  type WeekView,
} from "../shared/types";
import {
  BUILD_LOOKBACK_WEEKS,
  currentWeek,
  derivedVoteDeadlineAt,
  isBuildWeekId,
  isLaunchWeekId,
  isPreLaunch,
  kstDayStartIso,
  preLaunchVoteMessage,
  submissionWeek,
  weekFromMondayId,
  weekTimesFromMondayId,
  shiftWeekId,
} from "../shared/week";
import type { AppDb } from "./db/client";
import { getDb } from "./db/client";
import { adminAudit, guestbook, proposals, reports, settings, votes, weeks } from "./db/schema";
import { sha256, timingSafeEqualText } from "./crypto";
import type { MakeItPlzEnv } from "./env";
import { HttpError, withStep } from "./http";
import { listFeatureOffIds } from "./features/settings";
import { listOpsCounters } from "./opsCounters";
import { LAUNCH_CANDIDATES, WEEK0, WEEK0_FEATURES } from "./seed/data";
import { normalizeTitle } from "./text";

type ProposalRow = typeof proposals.$inferSelect;
const BLIND_AT = 4;
const HOME_LIMIT = 50;
const HALL_LIMIT = 100;
/** Shared networks (NAT/office) may share an IP; soft cap per proposal. */
export const VOTES_PER_IP_PER_PROPOSAL = 3;
/** Inclusive vote gap between 1st and 2nd that triggers operator pick (with public reason). */
export const CLOSE_MARGIN = 2;
/** Header carrying the one-time owner token for pending self-view. */
export const OWNER_TOKEN_HEADER = "x-proposal-owner-token";

const NOT_FOUND_PROPOSAL = { status: 404 as const, message: "제안을 찾지 못했어요.", code: "not_found" };

async function getSetting(db: AppDb, key: string): Promise<string | null> {
  const rows = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  return rows[0]?.value ?? null;
}

async function setSetting(db: AppDb, key: string, value: string): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

async function ensureSettings(db: AppDb): Promise<void> {
  for (const [key, value] of [
    ["writes_frozen", "0"],
    ["require_approval", "0"],
    ["candidates_seeded", "0"],
  ] as const) {
    if ((await getSetting(db, key)) === null) await setSetting(db, key, value);
  }
}

export async function readSettings(db: AppDb): Promise<PublicSettings> {
  return {
    writesFrozen: (await getSetting(db, "writes_frozen")) === "1",
    requireApproval: (await getSetting(db, "require_approval")) === "1",
  };
}

type WeekTimes = Pick<WeekView, "id" | "label" | "startsAt" | "voteDeadlineAt" | "shipsAt">;

function derivedTimes(week: WeekTimes): WeekTimes {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week.id)) return week;
  const times = weekTimesFromMondayId(week.id);
  return { id: times.id, label: times.label, startsAt: times.startsAt, voteDeadlineAt: times.voteDeadlineAt, shipsAt: times.shipsAt };
}

function weekInsert(db: AppDb, week: WeekTimes, flags: { carryProcessed: number; finalized: number }) {
  const times = derivedTimes(week);
  return db
    .insert(weeks)
    .values({
      id: times.id,
      label: times.label,
      startsAt: times.startsAt,
      voteDeadlineAt: times.voteDeadlineAt,
      shipsAt: times.shipsAt,
      carryProcessed: flags.carryProcessed,
      finalized: flags.finalized,
    })
    .onConflictDoNothing();
}

async function ensureWeekRow(db: AppDb, week: WeekView): Promise<void> {
  await weekInsert(db, week, { carryProcessed: 0, finalized: 0 });
}

async function ensureWeek0(db: AppDb): Promise<void> {
  await db.batch([
    weekInsert(db, WEEK0, { carryProcessed: 1, finalized: 1 }),
    ...WEEK0_FEATURES.map((feature) =>
      db
        .insert(proposals)
        .values({
          id: feature.id,
          weekId: WEEK0.id,
          title: feature.title,
          titleNorm: normalizeTitle(feature.title),
          detail: feature.detail,
          proposerName: feature.proposerName,
          status: "shipped",
          voteCount: feature.voteCount,
          carryCount: 0,
          reportCount: 0,
          category: feature.category,
          featureId: feature.featureId,
          createdAt: feature.createdAt,
          approvedAt: feature.createdAt,
          shippedAt: WEEK0.shipsAt,
        })
        .onConflictDoNothing(),
    ),
  ]);
}

async function seedCandidates(db: AppDb, now: Date): Promise<void> {
  if ((await getSetting(db, "candidates_seeded")) === "1") return;
  const week = currentWeek(now);
  const base = Date.parse("2026-12-21T00:10:00.000Z");
  await db.batch([
    weekInsert(db, week, { carryProcessed: 0, finalized: 0 }),
    ...LAUNCH_CANDIDATES.map((item, index) => {
      const createdAt = new Date(base + index * 60_000).toISOString();
      return db
        .insert(proposals)
        .values({
          id: item.id,
          weekId: week.id,
          title: item.title,
          titleNorm: normalizeTitle(item.title),
          detail: item.detail,
          proposerName: item.proposerName,
          status: "voting",
          voteCount: 0,
          carryCount: 0,
          reportCount: 0,
          category: item.category,
          createdAt,
          approvedAt: createdAt,
        })
        .onConflictDoNothing();
    }),
    db
      .insert(settings)
      .values({ key: "candidates_seeded", value: "1" })
      .onConflictDoUpdate({ target: settings.key, set: { value: "1" } }),
  ]);
}

type RolloverRow = { id: string; status: string; voteCount: number; createdAt: string; carryCount: number };

export type RolloverDecision<T extends RolloverRow> =
  | { kind: "winner"; ranked: T[]; winner: T }
  | { kind: "none"; ranked: T[] }
  | { kind: "tie"; ranked: T[]; tied: T[]; topVotes: number };

/**
 * Decide how a week should close.
 * - Existing winner status wins (operator already chose / override).
 * - All-zero field → no winner, no carry.
 * - Clear 1st (gap to 2nd > CLOSE_MARGIN) with topVotes > 0 → that candidate wins.
 * - Exact tie or 1st/2nd within CLOSE_MARGIN (inclusive) → pending operator pick;
 *   candidates are everyone within CLOSE_MARGIN of 1st.
 */
export function selectRolloverDecision<T extends RolloverRow>(rows: T[]): RolloverDecision<T> {
  const ranked = rows
    .filter((row) => row.status === "voting" || row.status === "winner")
    .sort((a, b) => b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt));
  // Shipped counts as already crowned — do not pick a second winner on a later rollover.
  const existingWinner =
    ranked.find((row) => row.status === "winner") ?? rows.find((row) => row.status === "shipped");
  if (existingWinner) return { kind: "winner", ranked, winner: existingWinner };

  const topVotes = ranked.reduce((max, row) => Math.max(max, row.voteCount), 0);
  if (topVotes <= 0) return { kind: "none", ranked };

  const secondVotes = ranked.length > 1 ? ranked[1]!.voteCount : undefined;
  if (secondVotes === undefined || topVotes - secondVotes > CLOSE_MARGIN) {
    return { kind: "winner", ranked, winner: ranked[0]! };
  }

  const tied = ranked.filter((row) => row.voteCount >= topVotes - CLOSE_MARGIN);
  return { kind: "tie", ranked, tied, topVotes };
}

/** @deprecated Prefer selectRolloverDecision. Returns a winner only for clear / existing-winner cases. */
export function selectRolloverWinner<T extends RolloverRow>(rows: T[]): { ranked: T[]; winner: T | undefined } {
  const decision = selectRolloverDecision(rows);
  return { ranked: decision.ranked, winner: decision.kind === "winner" ? decision.winner : undefined };
}

async function carryWeek(db: AppDb, week: typeof weeks.$inferSelect): Promise<"done" | "tie" | "skipped"> {
  const fresh = (await db.select().from(weeks).where(eq(weeks.id, week.id)).limit(1))[0];
  if (!fresh || fresh.carryProcessed === 1) return "skipped";
  week = fresh;
  const rows = await db.select().from(proposals).where(eq(proposals.weekId, week.id));
  const decision = selectRolloverDecision(rows);
  // Unresolved tie: leave carryProcessed/finalized alone so the operator can pick.
  if (decision.kind === "tie") return "tie";

  const winner = decision.kind === "winner" ? decision.winner : undefined;
  const ranked = decision.ranked;
  const nextId = shiftWeekId(week.id, 7);
  const nextWeek = weekFromMondayId(nextId);
  // No winner (all-zero week) → nothing carries forward.
  const carry = winner ? ranked.filter((row) => row.id !== winner.id && row.carryCount < 2).slice(0, 2) : [];
  const createdAt = new Date().toISOString();
  const markWeek = db
    .update(weeks)
    .set({ carryProcessed: 1, finalized: 1 })
    .where(and(eq(weeks.id, week.id), eq(weeks.carryProcessed, 0)));
  const nextWeekInsert = weekInsert(db, nextWeek, { carryProcessed: 0, finalized: 0 });
  const carryInserts = carry.map((row, index) =>
    db
      .insert(proposals)
      .values({
        id: crypto.randomUUID(),
        weekId: nextId,
        title: row.title,
        titleNorm: row.titleNorm || normalizeTitle(row.title),
        detail: row.detail,
        proposerName: row.proposerName,
        status: "voting",
        voteCount: 0,
        carryCount: row.carryCount + 1,
        carryRank: index + 2,
        reportCount: 0,
        category: row.category,
        sourceProposalId: row.id,
        createdAt,
        approvedAt: createdAt,
      })
      .onConflictDoNothing(),
  );
  // Only promote voting → winner. Never rewrite an already-shipped crown.
  if (winner && winner.status === "voting") {
    await db.batch([
      db
        .update(proposals)
        .set({ status: "winner" })
        .where(and(eq(proposals.id, winner.id), eq(proposals.status, "voting"))),
      nextWeekInsert,
      ...carryInserts,
      markWeek,
    ]);
    return "done";
  }
  await db.batch([nextWeekInsert, ...carryInserts, markWeek]);
  return "done";
}

export async function listPendingTies(db: AppDb, now = new Date()) {
  const due = await db.select().from(weeks).where(eq(weeks.carryProcessed, 0));
  const pending: {
    weekId: string;
    weekLabel: string;
    topVotes: number;
    candidates: ProposalAdmin[];
  }[] = [];
  for (const week of due) {
    if (!isLaunchWeekId(week.id)) continue;
    const deadline = derivedVoteDeadlineAt(week.id, week.voteDeadlineAt);
    if (!deadline || now.getTime() <= Date.parse(deadline)) continue;
    const rows = await db.select().from(proposals).where(eq(proposals.weekId, week.id));
    const decision = selectRolloverDecision(rows);
    if (decision.kind !== "tie") continue;
    const ancestry = await loadProposalAncestry(db, decision.tied);
    pending.push({
      weekId: week.id,
      weekLabel: /^\d{4}-\d{2}-\d{2}$/.test(week.id) ? weekTimesFromMondayId(week.id).label : week.label,
      topVotes: decision.topVotes,
      candidates: decision.tied.map((row) => toAdmin(row, operatorMadeFromMap(row, ancestry))),
    });
  }
  return pending;
}

async function carryDueWeeks(db: AppDb, now: Date): Promise<void> {
  const due = await db.select().from(weeks).where(eq(weeks.carryProcessed, 0));
  for (const week of due) {
    // Match lazy rollover: never finalize/carry pre-launch holding weeks (e.g. 2026-12-28).
    if (!isLaunchWeekId(week.id)) continue;
    const deadline = derivedVoteDeadlineAt(week.id, week.voteDeadlineAt);
    if (!deadline || now.getTime() <= Date.parse(deadline)) continue;
    await withStep(`carry_week:${week.id}`, () => carryWeek(db, week));
  }
}

function assertDb(env: MakeItPlzEnv): D1Database {
  if (!env.DB || typeof env.DB.prepare !== "function") {
    throw new HttpError(503, "데이터베이스가 연결되지 않았어요.", "db_unconfigured");
  }
  return env.DB;
}

/** 시드, 주차 생성, 이월. 공개 읽기 경로에서는 호출하지 않습니다. */
export async function prepareDb(env: MakeItPlzEnv, now = new Date()): Promise<AppDb> {
  const db = getDb(assertDb(env));
  await withStep("ensure_settings", () => ensureSettings(db));
  await withStep("ensure_week0", () => ensureWeek0(db));
  await withStep("ensure_current_week", () => ensureWeekRow(db, currentWeek(now)));
  await withStep("carry_due_weeks", () => carryDueWeeks(db, now));
  await withStep("seed_candidates", () => seedCandidates(db, now));
  return db;
}

export async function assertWritesOpen(env: MakeItPlzEnv): Promise<void> {
  const flag = await getSetting(getDb(env.DB), "writes_frozen");
  if (flag === "1") throw new HttpError(403, "지금은 제안과 투표를 잠시 멈춰 두었어요.", "writes_frozen");
}

function asStatus(value: string): ProposalStatus {
  if (value === "pending" || value === "voting" || value === "winner" || value === "shipped" || value === "impossible" || value === "blinded") {
    return value;
  }
  return "voting";
}

function asCategory(value: string | null): FeatureCategory | null {
  if (value === "util" || value === "toy" || value === "community" || value === "theme") return value;
  return null;
}

function asReason(value: string | null): ImpossibleReasonId | null {
  return isImpossibleReason(value) ? value : null;
}

export function toPublic(row: ProposalRow, operatorMade = isOperatorProposalId(row.id)): ProposalView {
  return {
    id: row.id,
    weekId: row.weekId,
    title: row.title,
    detail: row.detail,
    proposerName: row.proposerName,
    status: asStatus(row.status),
    impossibleReason: asReason(row.impossibleReason),
    impossibleComment: row.impossibleComment,
    voteCount: row.voteCount,
    carryCount: row.carryCount,
    carryRank: row.carryRank,
    category: asCategory(row.category),
    featureId: row.featureId,
    shippedAt: row.shippedAt,
    createdAt: row.createdAt,
    operatorMade,
  };
}

function toAdmin(row: ProposalRow, operatorMade = isOperatorProposalId(row.id)): ProposalAdmin {
  return { ...toPublic(row, operatorMade), reportCount: row.reportCount };
}

async function toAdminResolved(db: AppDb, id: string): Promise<ProposalAdmin> {
  const row = await mustProposal(db, id);
  const ancestry = await loadProposalAncestry(db, [row]);
  return toAdmin(row, operatorMadeFromMap(row, ancestry));
}

/** Load sourceProposalId ancestors (carry depth ≤ 2) so operator origin survives UUID carries. */
async function loadProposalAncestry(db: AppDb, rows: ProposalRow[]): Promise<Map<string, ProposalRow>> {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const nextMissing = (candidates: (string | null | undefined)[]) =>
    [...new Set(candidates.filter((id): id is string => typeof id === "string" && id.length > 0 && !byId.has(id)))];
  let missing = nextMissing(rows.map((row) => row.sourceProposalId));
  for (let depth = 0; depth < 3 && missing.length > 0; depth += 1) {
    const parents = await db.select().from(proposals).where(inArray(proposals.id, missing));
    for (const parent of parents) byId.set(parent.id, parent);
    missing = nextMissing(parents.map((row) => row.sourceProposalId));
  }
  return byId;
}

export function operatorMadeFromMap(row: ProposalRow, byId: Map<string, ProposalRow>): boolean {
  return isOperatorOrigin(row, (id) => byId.get(id));
}

/** Walk sourceProposalId for a single row (share page, one-off). */
export async function resolveOperatorMade(db: AppDb, row: ProposalRow): Promise<boolean> {
  if (isOperatorProposalId(row.id)) return true;
  const byId = await loadProposalAncestry(db, [row]);
  return operatorMadeFromMap(row, byId);
}

async function mustProposal(db: AppDb, id: string): Promise<ProposalRow> {
  const rows = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
  const row = rows[0];
  if (!row) throw new HttpError(NOT_FOUND_PROPOSAL.status, NOT_FOUND_PROPOSAL.message, NOT_FOUND_PROPOSAL.code);
  return row;
}

/** Public read/write: pending matches a missing id (same status/body). */
function assertPublicProposal(row: ProposalRow): void {
  if (row.status === "pending") {
    throw new HttpError(NOT_FOUND_PROPOSAL.status, NOT_FOUND_PROPOSAL.message, NOT_FOUND_PROPOSAL.code);
  }
}

async function audit(db: AppDb, action: string, targetId: string | null, detail: string): Promise<void> {
  await db.insert(adminAudit).values({
    action,
    targetId,
    detail,
    createdAt: new Date().toISOString(),
  });
}

function isUniqueConflict(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current; depth += 1) {
    const message = current instanceof Error ? current.message : String(current);
    if (message.includes("UNIQUE") || message.includes("unique")) return true;
    current = current instanceof Error ? current.cause : undefined;
  }
  return false;
}

/** 닫힌 런칭 회차만 이월합니다. 읽기 실패로 번지지 않게 호출 쪽에서 삼킵니다. */
export async function lazyRolloverClosedRounds(env: MakeItPlzEnv, now = new Date()): Promise<void> {
  const db = getDb(env.DB);
  if ((await getSetting(db, "writes_frozen")) === "1") return;
  const due = await db.select().from(weeks).where(eq(weeks.carryProcessed, 0));
  for (const week of due) {
    if (!isLaunchWeekId(week.id)) continue;
    const deadline = derivedVoteDeadlineAt(week.id, week.voteDeadlineAt);
    if (!deadline || now.getTime() <= Date.parse(deadline)) continue;
    await carryWeek(db, week);
  }
}

async function lazyRolloverQuietly(env: MakeItPlzEnv, now: Date): Promise<void> {
  try {
    await lazyRolloverClosedRounds(env, now);
  } catch {
    // 공개 읽기는 이월 실패로 깨지지 않습니다.
  }
}

export async function listHome(env: MakeItPlzEnv, sort: "votes" | "new", now = new Date()) {
  await lazyRolloverQuietly(env, now);
  const db = getDb(env.DB);
  const week = currentWeek(now);
  const submission = submissionWeek(now);
  const activeOrder = sort === "new" ? [desc(proposals.createdAt)] : [desc(proposals.voteCount), asc(proposals.createdAt)];
  const [active, excluded, prefs, weekRows] = await Promise.all([
    db
      .select()
      .from(proposals)
      .where(and(eq(proposals.weekId, week.id), inArray(proposals.status, ["voting", "winner", "shipped"])))
      .orderBy(...activeOrder)
      .limit(HOME_LIMIT),
    db
      .select()
      .from(proposals)
      .where(and(eq(proposals.weekId, week.id), eq(proposals.status, "impossible")))
      .orderBy(desc(proposals.createdAt))
      .limit(HOME_LIMIT),
    readSettings(db),
    db.select().from(weeks).where(eq(weeks.id, week.id)).limit(1),
  ]);
  const weekRow = weekRows[0];
  const buildPhase = resolvePlazaBuildPhase(week.voteOpen, weekRow?.carryProcessed === 0, active);
  const previousBuilds = await loadPreviousBuilds(db, week, now);
  const ancestry = await loadProposalAncestry(db, [...active, ...excluded]);
  return {
    week,
    submission: { weekId: submission.id, label: submission.label, queued: submission.id !== week.id },
    proposals: active.map((row) => toPublic(row, operatorMadeFromMap(row, ancestry))),
    excluded: excluded.map((row) => toPublic(row, operatorMadeFromMap(row, ancestry))),
    settings: prefs,
    pendingTie: buildPhase === "tie",
    buildPhase,
    previousBuild: previousBuilds[0] ?? null,
    previousBuilds,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
  };
}

const CARRY_WITHDRAW_COMMENT = "차순위로 제작하게 되어 이번 투표에서 뺐어요.";

const PUBLIC_BUILD_STATUSES = ["voting", "winner", "shipped", "impossible"] as const;

function isPublicBuildStatus(status: string): boolean {
  return (PUBLIC_BUILD_STATUSES as readonly string[]).includes(status);
}

function excludedWinnerFrom(rows: ProposalRow[], weekProcessed: boolean): ExcludedWinnerView | null {
  if (!weekProcessed) return null;
  const impossible = rows
    .filter(
      (row) =>
        row.status === "impossible" && row.voteCount > 0 && row.impossibleComment !== CARRY_WITHDRAW_COMMENT,
    )
    .sort((a, b) => b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt));
  const top = impossible[0];
  if (!top) return null;
  const publicMax = rows
    .filter((row) => isPublicBuildStatus(row.status))
    .reduce((max, row) => Math.max(max, row.voteCount), 0);
  if (top.voteCount < publicMax) return null;
  return {
    id: top.id,
    title: top.title,
    reason: asReason(top.impossibleReason),
    reasonLabel: reasonLabel(top.impossibleReason),
    comment: top.impossibleComment,
  };
}

function featuredBuildRow(phase: PlazaBuildPhase, rows: ProposalRow[]): ProposalRow | undefined {
  if (phase === "shipped") return rows.find((row) => row.status === "shipped");
  if (phase === "winner") return rows.find((row) => row.status === "winner");
  if (phase === "pending_leader") {
    const decision = selectRolloverDecision(rows);
    return decision.kind === "winner" ? rows.find((row) => row.id === decision.winner.id) : undefined;
  }
  return undefined;
}

async function loadWeekBuildRows(db: AppDb, weekId: string): Promise<ProposalRow[]> {
  const rows = await db.select().from(proposals).where(eq(proposals.weekId, weekId));
  return rows.filter((row) => isPublicBuildStatus(row.status));
}

async function snapshotWeekBuild(db: AppDb, weekId: string, now: Date): Promise<PreviousBuildView | null> {
  if (!isBuildWeekId(weekId)) return null;
  const times = weekTimesFromMondayId(weekId);
  const weekRow = (await db.select().from(weeks).where(eq(weeks.id, weekId)).limit(1))[0];
  const rows = await loadWeekBuildRows(db, weekId);
  const voteOpen = now.getTime() <= Date.parse(times.voteDeadlineAt);
  const crowned = rows.some((row) => row.status === "winner" || row.status === "shipped");
  const phase = crowned
    ? resolvePlazaBuildPhase(false, weekRow?.carryProcessed !== 1, rows)
    : resolvePlazaBuildPhase(voteOpen, weekRow?.carryProcessed !== 1, rows);
  const weekProcessed = weekRow?.carryProcessed === 1;
  const excludedWinner = excludedWinnerFrom(rows, weekProcessed);
  const featured = featuredBuildRow(phase, rows);
  const delayed =
    now.getTime() > Date.parse(times.shipDeadlineAt) && (phase === "winner" || phase === "pending_leader");
  let fallback: PreviousBuildView["fallback"] = null;
  if (excludedWinner) {
    fallback = phase === "winner" || phase === "shipped" ? "building" : "choosing";
  }
  return {
    weekId,
    weekLabel: times.label,
    phase,
    title: featured?.title ?? excludedWinner?.title ?? null,
    proposalId: featured?.id ?? null,
    featureId: featured?.featureId ?? null,
    shipsAt: times.shipsAt,
    shipDeadlineAt: times.shipDeadlineAt,
    delayed,
    excludedWinner,
    fallback,
    pickReason: featured?.pickReason ?? null,
  };
}

function previousBuildVisible(build: PreviousBuildView, currentVoteOpen: boolean): boolean {
  if (build.delayed) return true;
  if (!currentVoteOpen) return false;
  if (build.phase === "no_winner" && !build.excludedWinner) return false;
  return true;
}

function currentWeekBuildVisible(build: PreviousBuildView, currentVoteOpen: boolean): boolean {
  if (currentVoteOpen) return false;
  return build.fallback === "choosing" || build.delayed;
}

/** 공개 홈 읽기 전용. rollover/쓰기를 하지 않습니다. 지연 건을 앞에 둡니다. */
async function loadPreviousBuilds(db: AppDb, current: WeekView, now: Date): Promise<PreviousBuildView[]> {
  const builds: PreviousBuildView[] = [];
  if (!current.voteOpen) {
    const currentBuild = await snapshotWeekBuild(db, current.id, now);
    if (currentBuild && currentWeekBuildVisible(currentBuild, current.voteOpen)) builds.push(currentBuild);
  }
  for (let step = 1; step <= BUILD_LOOKBACK_WEEKS; step += 1) {
    const weekId = shiftWeekId(current.id, -7 * step);
    const build = await snapshotWeekBuild(db, weekId, now);
    if (!build) continue;
    if (step >= 2) {
      if (build.delayed) builds.push(build);
      continue;
    }
    if (previousBuildVisible(build, current.voteOpen)) builds.push(build);
  }
  return builds.sort((a, b) => Number(b.delayed) - Number(a.delayed) || b.weekId.localeCompare(a.weekId));
}

export async function listAdminBuilds(db: AppDb, now = new Date()): Promise<AdminBuildItem[]> {
  const current = currentWeek(now);
  const weekIds = new Set<string>();
  for (let step = 0; step <= BUILD_LOOKBACK_WEEKS; step += 1) {
    const weekId = shiftWeekId(current.id, -7 * step);
    if (isBuildWeekId(weekId)) weekIds.add(weekId);
  }
  const winnerRows = await db.select({ weekId: proposals.weekId }).from(proposals).where(eq(proposals.status, "winner"));
  for (const row of winnerRows) {
    if (isBuildWeekId(row.weekId)) weekIds.add(row.weekId);
  }
  const items: AdminBuildItem[] = [];
  for (const weekId of [...weekIds].sort().reverse()) {
    const snap = await snapshotWeekBuild(db, weekId, now);
    if (!snap) continue;
    if (snap.phase === "shipped") continue;
    const inProgress =
      snap.phase === "winner" ||
      snap.phase === "pending_leader" ||
      snap.phase === "tie" ||
      snap.delayed ||
      snap.fallback !== null;
    if (!inProgress) continue;
    const rows = await loadWeekBuildRows(db, weekId);
    items.push({
      weekId: snap.weekId,
      weekLabel: snap.weekLabel,
      phase: snap.phase,
      title: snap.title,
      proposalId: snap.proposalId,
      shipsAt: snap.shipsAt,
      shipDeadlineAt: snap.shipDeadlineAt,
      overdue: snap.delayed,
      delayed: snap.delayed,
      fallback: snap.fallback,
      excludedWinner: snap.excludedWinner,
      candidates: rows
        .slice()
        .sort((a, b) => b.voteCount - a.voteCount || a.createdAt.localeCompare(b.createdAt))
        .map((row) => ({
          id: row.id,
          title: row.title,
          status: asStatus(row.status),
          voteCount: row.voteCount,
          proposerName: row.proposerName,
        })),
    });
  }
  return items;
}

/** Public plaza bar — read-only, no rollover side effects. */
export function resolvePlazaBuildPhase(
  voteOpen: boolean,
  weekUnprocessed: boolean,
  rows: RolloverRow[],
): PlazaBuildPhase {
  if (voteOpen) return "voting";
  if (rows.some((row) => row.status === "shipped")) return "shipped";
  if (rows.some((row) => row.status === "winner")) return "winner";
  // Processed weeks must not auto-crown a runner-up after the winner was marked impossible.
  if (!weekUnprocessed) return "no_winner";
  const decision = selectRolloverDecision(rows);
  if (decision.kind === "tie") return "tie";
  if (decision.kind === "winner") return "pending_leader";
  return "no_winner";
}

function randomOwnerToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createProposal(
  env: MakeItPlzEnv,
  input: { title: string; detail: string; proposerName: string },
  now = new Date(),
) {
  const db = getDb(env.DB);
  const prefs = await readSettings(db);
  await lazyRolloverQuietly(env, now);
  const target = submissionWeek(now);
  await ensureWeekRow(db, target);
  const status = prefs.requireApproval ? "pending" : "voting";
  const id = crypto.randomUUID();
  const createdAt = now.toISOString();
  const ownerToken = randomOwnerToken();
  const ownerTokenHash = await sha256(ownerToken);
  try {
    await db.insert(proposals).values({
      id,
      weekId: target.id,
      title: input.title,
      titleNorm: normalizeTitle(input.title),
      detail: input.detail,
      proposerName: input.proposerName,
      status,
      voteCount: 0,
      carryCount: 0,
      reportCount: 0,
      createdAt,
      approvedAt: status === "voting" ? createdAt : null,
      ownerTokenHash,
    });
  } catch (error) {
    if (isUniqueConflict(error)) throw new HttpError(409, "이번 주에 같은 제목이 이미 있어요.", "duplicate_title");
    throw error;
  }
  const row = await mustProposal(db, id);
  return {
    proposal: toPublic(row),
    pending: status === "pending",
    queued: target.id !== currentWeek(now).id,
    ownerToken,
  };
}

/**
 * Owner-only pending (or later) self-view. Missing id, wrong/missing token, and
 * proposals without a stored hash all return the same public 404.
 */
export async function readOwnedProposal(env: MakeItPlzEnv, id: string, ownerToken: string | null) {
  const db = getDb(env.DB);
  const notFound = () => {
    throw new HttpError(NOT_FOUND_PROPOSAL.status, NOT_FOUND_PROPOSAL.message, NOT_FOUND_PROPOSAL.code);
  };
  if (!ownerToken) notFound();
  const rows = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
  const row = rows[0];
  if (!row || !row.ownerTokenHash) notFound();
  const providedHash = await sha256(ownerToken!);
  if (!timingSafeEqualText(providedHash, row!.ownerTokenHash!)) notFound();
  return {
    id: row!.id,
    title: row!.title,
    status: asStatus(row!.status),
  };
}

export async function toggleVote(
  env: MakeItPlzEnv,
  proposalId: string,
  voterHash: string,
  voterIpHash: string,
  now = new Date(),
) {
  const db = getDb(env.DB);
  await lazyRolloverQuietly(env, now);
  const proposal = await mustProposal(db, proposalId);
  assertPublicProposal(proposal);
  if (isPreLaunch(now) || !isLaunchWeekId(proposal.weekId)) {
    throw new HttpError(409, preLaunchVoteMessage(), "prelaunch_vote");
  }
  const week = currentWeek(now);
  if (proposal.weekId !== week.id) throw new HttpError(409, "이번 주 제안이 아니에요.", "wrong_week");
  if (!week.voteOpen) throw new HttpError(409, "이번 주 투표가 마감됐어요.", "vote_closed");
  if (proposal.status !== "voting") throw new HttpError(409, "지금은 투표할 수 없어요.", "not_voting");
  const existing = await db
    .select()
    .from(votes)
    .where(and(eq(votes.proposalId, proposalId), eq(votes.voterHash, voterHash)))
    .limit(1);
  if (existing[0]) {
    await db.delete(votes).where(and(eq(votes.proposalId, proposalId), eq(votes.voterHash, voterHash)));
  } else {
    const fromIp = await db
      .select({ n: count() })
      .from(votes)
      .where(and(eq(votes.proposalId, proposalId), eq(votes.ipHash, voterIpHash)));
    if (Number(fromIp[0]?.n ?? 0) >= VOTES_PER_IP_PER_PROPOSAL) {
      throw new HttpError(429, "이 제안에는 더 이상 표를 넣을 수 없어요.", "vote_ip_cap");
    }
    await db
      .insert(votes)
      .values({ proposalId, voterHash, ipHash: voterIpHash, createdAt: now.toISOString() })
      .onConflictDoNothing();
  }
  const counted = await db.select({ n: count() }).from(votes).where(eq(votes.proposalId, proposalId));
  const voteCount = Number(counted[0]?.n ?? 0);
  await db.update(proposals).set({ voteCount }).where(eq(proposals.id, proposalId));
  return { voted: !existing[0], voteCount };
}

export async function reportProposal(
  env: MakeItPlzEnv,
  proposalId: string,
  reporterHash: string,
  reporterIpHash: string,
  now = new Date(),
) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, proposalId);
  assertPublicProposal(proposal);
  if (proposal.status === "blinded") return { already: true, blinded: true, reportCount: proposal.reportCount };
  const existing = await db
    .select()
    .from(reports)
    .where(and(eq(reports.proposalId, proposalId), eq(reports.reporterHash, reporterHash)))
    .limit(1);
  if (existing[0]) return { already: true, blinded: false, reportCount: proposal.reportCount };
  await db
    .insert(reports)
    .values({ proposalId, reporterHash, ipHash: reporterIpHash, createdAt: now.toISOString() })
    .onConflictDoNothing();
  const counted = await db.select({ n: count() }).from(reports).where(eq(reports.proposalId, proposalId));
  const distinctIps = await db
    .select({ n: sql<number>`count(distinct ${reports.ipHash})` })
    .from(reports)
    .where(eq(reports.proposalId, proposalId));
  const reportCount = Number(counted[0]?.n ?? 0);
  const ipCount = Number(distinctIps[0]?.n ?? 0);
  // Auto-hide only applies to already-public voting rows; pending stays in the approval queue.
  const blind = reportCount >= BLIND_AT && ipCount >= BLIND_AT && proposal.status === "voting";
  await db
    .update(proposals)
    .set({ reportCount, status: blind ? "blinded" : proposal.status })
    .where(eq(proposals.id, proposalId));
  return { already: false, blinded: blind, reportCount };
}

export async function voterProposalIds(env: MakeItPlzEnv, voterHash: string): Promise<string[]> {
  const db = getDb(env.DB);
  const rows = await db.select({ proposalId: votes.proposalId }).from(votes).where(eq(votes.voterHash, voterHash));
  return rows.map((row) => row.proposalId);
}

export async function listHall(env: MakeItPlzEnv): Promise<HallEntry[]> {
  const db = getDb(env.DB);
  const shipped = await db
    .select({
      proposal: proposals,
      weekLabel: weeks.label,
    })
    .from(proposals)
    .leftJoin(weeks, eq(proposals.weekId, weeks.id))
    .where(eq(proposals.status, "shipped"))
    .orderBy(desc(proposals.shippedAt))
    .limit(HALL_LIMIT);
  const ancestry = await loadProposalAncestry(
    db,
    shipped.map(({ proposal }) => proposal),
  );
  return shipped.map(({ proposal, weekLabel }) => ({
    proposalId: proposal.id,
    weekId: proposal.weekId,
    weekLabel: /^\d{4}-\d{2}-\d{2}$/.test(proposal.weekId) ? weekTimesFromMondayId(proposal.weekId).label : (weekLabel ?? proposal.weekId),
    title: proposal.title,
    detail: proposal.detail,
    proposerName: proposal.proposerName,
    voteCount: proposal.voteCount,
    shippedAt: proposal.shippedAt ?? proposal.createdAt,
    featureId: proposal.featureId,
    category: asCategory(proposal.category),
    operatorMade: operatorMadeFromMap(proposal, ancestry),
    pickReason: proposal.pickReason ?? null,
  }));
}

function asGuestbookStatus(value: string | null | undefined): GuestbookStatus {
  if (value === "pending" || value === "published" || value === "rejected") return value;
  return "published";
}

export async function listGuestbook(env: MakeItPlzEnv, includeHidden: boolean) {
  const db = getDb(env.DB);
  if (includeHidden) {
    const rows = await db.select().from(guestbook).orderBy(desc(guestbook.createdAt)).limit(100);
    return rows.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      message: row.message,
      createdAt: row.createdAt,
      hidden: row.hidden === 1,
      status: asGuestbookStatus(row.status),
    }));
  }
  // Public: never expose pending or rejected; also respect hide switch.
  const rows = await db
    .select()
    .from(guestbook)
    .where(and(eq(guestbook.status, "published"), eq(guestbook.hidden, 0)))
    .orderBy(desc(guestbook.createdAt))
    .limit(50);
  return rows.map((row) => ({
    id: row.id,
    nickname: row.nickname,
    message: row.message,
    createdAt: row.createdAt,
  }));
}

export async function createGuestbook(env: MakeItPlzEnv, nickname: string, message: string, now = new Date()) {
  const db = getDb(env.DB);
  const prefs = await readSettings(db);
  const status: GuestbookStatus = prefs.requireApproval ? "pending" : "published";
  const id = crypto.randomUUID();
  const createdAt = now.toISOString();
  await db.insert(guestbook).values({
    id,
    nickname,
    message,
    hidden: 0,
    status,
    createdAt,
  });
  return { id, nickname, message, createdAt, pending: status === "pending", status };
}

export async function adminOverview(env: MakeItPlzEnv, devBypass: boolean, now = new Date()) {
  const db = getDb(env.DB);
  const proposalRows = await db.select().from(proposals).orderBy(desc(proposals.createdAt)).limit(300);
  const notes = await db.select().from(guestbook).orderBy(desc(guestbook.createdAt)).limit(100);
  const auditRows = await db.select().from(adminAudit).orderBy(desc(adminAudit.createdAt)).limit(30);
  const ancestry = await loadProposalAncestry(db, proposalRows);
  return {
    devBypass,
    settings: await readSettings(db),
    featureOffIds: await listFeatureOffIds(env),
    pendingTies: await listPendingTies(db, now),
    builds: await listAdminBuilds(db, now),
    proposals: proposalRows.map((row) => toAdmin(row, operatorMadeFromMap(row, ancestry))),
    guestbook: notes.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      message: row.message,
      hidden: row.hidden === 1,
      status: asGuestbookStatus(row.status),
      createdAt: row.createdAt,
    })),
    audit: auditRows.map((row) => ({
      id: row.id,
      action: row.action,
      targetId: row.targetId,
      detail: row.detail,
      createdAt: row.createdAt,
    })),
    ops: await listOpsCounters(env, now),
  };
}

export async function markImpossible(env: MakeItPlzEnv, id: string, reason: ImpossibleReasonId, comment: string) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status === "shipped") throw new HttpError(409, "이미 배포된 기능은 내릴 수 없어요.", "shipped");
  await db
    .update(proposals)
    .set({ status: "impossible", impossibleReason: reason, impossibleComment: comment })
    .where(eq(proposals.id, id));
  await audit(db, "impossible", id, `${reason}: ${comment}`);
  return toAdminResolved(db, id);
}

export async function markWinner(
  env: MakeItPlzEnv,
  id: string,
  input: { pickReason?: string | null } = {},
  now = new Date(),
) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status === "impossible" || proposal.status === "blinded" || proposal.status === "shipped" || proposal.status === "pending") {
    throw new HttpError(409, "이 제안은 1등으로 올릴 수 없어요.", "bad_status");
  }

  const weekRows = await db.select().from(weeks).where(eq(weeks.id, proposal.weekId)).limit(1);
  const week = weekRows[0];
  const deadline = week ? derivedVoteDeadlineAt(week.id, week.voteDeadlineAt) : null;
  let requiresReason = false;
  if (week && week.carryProcessed === 0 && deadline && now.getTime() > Date.parse(deadline)) {
    const rows = await db.select().from(proposals).where(eq(proposals.weekId, week.id));
    const decision = selectRolloverDecision(rows);
    if (decision.kind === "tie") {
      requiresReason = true;
      if (!decision.tied.some((row) => row.id === id)) {
        throw new HttpError(409, "동점 후보 중에서만 고를 수 있어요.", "tie_only");
      }
    }
  }

  const pickReason = (input.pickReason ?? "").trim();
  if (requiresReason) {
    if (pickReason.length < 2) {
      throw new HttpError(400, "고른 이유를 짧게 적어 주세요.", "reason_required");
    }
    if (pickReason.length > 80) {
      throw new HttpError(400, "이유는 80자 이하로 적어 주세요.", "reason_too_long");
    }
  }

  if (week && week.carryProcessed === 1) {
    await withdrawCarriedCopy(db, proposal);
  }

  await db.update(proposals).set({ status: "voting" }).where(and(eq(proposals.weekId, proposal.weekId), eq(proposals.status, "winner")));
  await db
    .update(proposals)
    .set({
      status: "winner",
      pickReason: requiresReason ? pickReason : proposal.pickReason,
    })
    .where(eq(proposals.id, id));
  await audit(db, "winner", id, requiresReason ? `${proposal.title} · ${pickReason}` : proposal.title);

  // Resolving a pending tie (or any past-deadline unprocessed week) completes carry in the same step.
  if (week && week.carryProcessed === 0 && deadline && now.getTime() > Date.parse(deadline)) {
    await withStep(`carry_week:${week.id}`, () => carryWeek(db, week));
  }

  return toAdminResolved(db, id);
}

export async function markShipped(env: MakeItPlzEnv, id: string, featureId: string | null) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status === "impossible" || proposal.status === "blinded") {
    throw new HttpError(409, "이 제안은 배포 완료로 표시할 수 없어요.", "bad_status");
  }
  await db
    .update(proposals)
    .set({
      status: "shipped",
      shippedAt: new Date().toISOString(),
      featureId: featureId ?? proposal.featureId,
    })
    .where(eq(proposals.id, id));
  await audit(db, "ship", id, featureId ?? proposal.title);
  return toAdminResolved(db, id);
}

export async function restoreProposal(env: MakeItPlzEnv, id: string) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status === "pending") {
    throw new HttpError(409, "승인 대기 제안은 승인으로만 공개할 수 있어요.", "restore_pending");
  }
  if (!proposal.approvedAt) {
    throw new HttpError(409, "승인된 적 없는 제안은 투표 중으로 되돌릴 수 없어요.", "restore_unapproved");
  }
  if (proposal.status !== "blinded" && proposal.status !== "impossible") {
    throw new HttpError(409, "가려지거나 구현 불가로 표시된 제안만 되돌릴 수 있어요.", "restore_status");
  }
  await db
    .update(proposals)
    .set({ status: "voting", impossibleReason: null, impossibleComment: null, shippedAt: null })
    .where(eq(proposals.id, id));
  await audit(db, "restore", id, "voting");
  return toAdminResolved(db, id);
}

/**
 * After carry, a runner-up may already sit on next week's plaza.
 * Voting copies are withdrawn as impossible/policy so existing votes stay recorded.
 */
async function withdrawCarriedCopy(db: AppDb, proposal: ProposalRow): Promise<void> {
  const nextId = shiftWeekId(proposal.weekId, 7);
  const copies = await db
    .select()
    .from(proposals)
    .where(and(eq(proposals.weekId, nextId), eq(proposals.sourceProposalId, proposal.id)));
  for (const copy of copies) {
    if (copy.status !== "voting") continue;
    await db
      .update(proposals)
      .set({
        status: "impossible",
        impossibleReason: "policy",
        impossibleComment: CARRY_WITHDRAW_COMMENT,
      })
      .where(eq(proposals.id, copy.id));
    await audit(db, "withdraw_carry", copy.id, `${proposal.title} → ${nextId}`);
  }
}

/**
 * Approve a pending proposal.
 * Before its week's vote deadline: become voting on the same week.
 * After the deadline: place as a fresh voting candidate on submissionWeek(now)
 * After launch, late approval goes to the currently open round. Pre-launch weekend still queues the next id. Never counts as a carry.
 */
export async function approveProposal(env: MakeItPlzEnv, id: string, now = new Date()) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status !== "pending") throw new HttpError(409, "승인 대기 중인 제안이 아니에요.", "not_pending");

  let targetWeekId = proposal.weekId;
  const weekRow = (await db.select().from(weeks).where(eq(weeks.id, proposal.weekId)).limit(1))[0];
  const deadlineIso = derivedVoteDeadlineAt(proposal.weekId, weekRow?.voteDeadlineAt);
  if (deadlineIso && now.getTime() > Date.parse(deadlineIso)) {
    const target = submissionWeek(now);
    await ensureWeekRow(db, target);
    targetWeekId = target.id;
  }
  const relocated = targetWeekId !== proposal.weekId;

  try {
    await db
      .update(proposals)
      .set({
        status: "voting",
        weekId: targetWeekId,
        // Fresh plaza candidate — do not consume carry slots.
        voteCount: 0,
        carryCount: 0,
        carryRank: null,
        sourceProposalId: null,
        approvedAt: now.toISOString(),
      })
      .where(eq(proposals.id, id));
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new HttpError(409, "옮기려는 주에 같은 제목이 이미 있어요. 승인은 보류 상태로 남겨 두었어요.", "duplicate_title");
    }
    throw error;
  }

  await audit(db, "approve", id, relocated ? `${proposal.title} → ${targetWeekId}` : proposal.title);
  const updated = await toAdminResolved(db, id);
  return { proposal: updated, placedInWeekId: updated.weekId, relocated };
}

export async function rejectProposal(env: MakeItPlzEnv, id: string) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status !== "pending") throw new HttpError(409, "승인 대기 중인 제안이 아니에요.", "not_pending");
  await db.update(proposals).set({ status: "blinded" }).where(eq(proposals.id, id));
  await audit(db, "reject", id, proposal.title);
  return toAdminResolved(db, id);
}

export async function blindProposal(env: MakeItPlzEnv, id: string) {
  const db = getDb(env.DB);
  const proposal = await mustProposal(db, id);
  if (proposal.status === "shipped") throw new HttpError(409, "배포된 기록은 가리지 않아요.", "shipped");
  await db.update(proposals).set({ status: "blinded" }).where(eq(proposals.id, id));
  await audit(db, "blind", id, proposal.title);
  return toAdminResolved(db, id);
}

async function mustGuestbook(db: AppDb, id: string) {
  const rows = await db.select().from(guestbook).where(eq(guestbook.id, id)).limit(1);
  if (!rows[0]) throw new HttpError(404, "방명록을 찾지 못했어요.", "not_found");
  return rows[0];
}

export async function setGuestbookHidden(env: MakeItPlzEnv, id: string, hidden: boolean) {
  const db = getDb(env.DB);
  const row = await mustGuestbook(db, id);
  await db.update(guestbook).set({ hidden: hidden ? 1 : 0 }).where(eq(guestbook.id, id));
  await audit(db, hidden ? "guestbook_hide" : "guestbook_show", id, row.message);
  return { id, hidden, status: asGuestbookStatus(row.status) };
}

export async function approveGuestbook(env: MakeItPlzEnv, id: string) {
  const db = getDb(env.DB);
  const row = await mustGuestbook(db, id);
  if (asGuestbookStatus(row.status) !== "pending") {
    throw new HttpError(409, "승인 대기 중인 방명록이 아니에요.", "not_pending");
  }
  await db.update(guestbook).set({ status: "published", hidden: 0 }).where(eq(guestbook.id, id));
  await audit(db, "guestbook_approve", id, row.message);
  return { id, status: "published" as const, hidden: false };
}

export async function rejectGuestbook(env: MakeItPlzEnv, id: string) {
  const db = getDb(env.DB);
  const row = await mustGuestbook(db, id);
  if (asGuestbookStatus(row.status) !== "pending") {
    throw new HttpError(409, "승인 대기 중인 방명록이 아니에요.", "not_pending");
  }
  await db.update(guestbook).set({ status: "rejected", hidden: 1 }).where(eq(guestbook.id, id));
  await audit(db, "guestbook_reject", id, row.message);
  return { id, status: "rejected" as const, hidden: true };
}

export async function updateSettings(env: MakeItPlzEnv, input: { writesFrozen?: boolean; requireApproval?: boolean }) {
  const db = getDb(env.DB);
  if (typeof input.writesFrozen === "boolean") await setSetting(db, "writes_frozen", input.writesFrozen ? "1" : "0");
  if (typeof input.requireApproval === "boolean") await setSetting(db, "require_approval", input.requireApproval ? "1" : "0");
  const next = await readSettings(db);
  await audit(db, "settings", null, JSON.stringify(next));
  return next;
}

export function proposalRateRules(now: Date) {
  return [
    { sinceIso: new Date(now.getTime() - 10 * 60 * 1000).toISOString(), max: 1 },
    { sinceIso: kstDayStartIso(now), max: 3 },
  ];
}

export function voteRateRules(now: Date) {
  return [
    { sinceIso: new Date(now.getTime() - 10 * 60 * 1000).toISOString(), max: 40 },
    { sinceIso: kstDayStartIso(now), max: 200 },
  ];
}

export function guestbookRateRules(now: Date) {
  return [
    { sinceIso: new Date(now.getTime() - 30 * 1000).toISOString(), max: 1 },
    { sinceIso: kstDayStartIso(now), max: 15 },
  ];
}

export function reportRateRules(now: Date) {
  return [{ sinceIso: kstDayStartIso(now), max: 20 }];
}
