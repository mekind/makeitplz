import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const weeks = sqliteTable("weeks", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  startsAt: text("starts_at").notNull(),
  voteDeadlineAt: text("vote_deadline_at").notNull(),
  shipsAt: text("ships_at").notNull(),
  carryProcessed: integer("carry_processed").notNull().default(0),
  finalized: integer("finalized").notNull().default(0),
});

export const proposals = sqliteTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    weekId: text("week_id").notNull(),
    title: text("title").notNull(),
    titleNorm: text("title_norm").notNull().default(""),
    detail: text("detail").notNull().default(""),
    proposerName: text("proposer_name").notNull(),
    status: text("status").notNull(),
    impossibleReason: text("impossible_reason"),
    impossibleComment: text("impossible_comment"),
    voteCount: integer("vote_count").notNull().default(0),
    carryCount: integer("carry_count").notNull().default(0),
    carryRank: integer("carry_rank"),
    reportCount: integer("report_count").notNull().default(0),
    category: text("category"),
    featureId: text("feature_id"),
    sourceProposalId: text("source_proposal_id"),
    createdAt: text("created_at").notNull(),
    shippedAt: text("shipped_at"),
    /** Set when publicly listed without pending review, or when an admin approves. */
    approvedAt: text("approved_at"),
    /** SHA-256 hex of owner token for pending self-view. Never returned publicly. */
    ownerTokenHash: text("owner_token_hash"),
    /** Public reason when an operator resolves a close/tie pick. */
    pickReason: text("pick_reason"),
  },
  (table) => [
    index("idx_proposals_week_status_votes").on(table.weekId, table.status, table.voteCount),
    index("idx_proposals_status_shipped").on(table.status, table.shippedAt),
    uniqueIndex("uniq_proposals_week_title").on(table.weekId, table.titleNorm),
  ],
);

export const votes = sqliteTable(
  "votes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    proposalId: text("proposal_id").notNull(),
    voterHash: text("voter_hash").notNull(),
    /** Salted IP hash (same scheme as rate limits). Nullable for legacy rows. */
    ipHash: text("ip_hash"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uniq_vote").on(table.proposalId, table.voterHash),
    index("idx_votes_voter_proposal").on(table.voterHash, table.proposalId),
    index("idx_votes_proposal_ip").on(table.proposalId, table.ipHash),
  ],
);

export const reports = sqliteTable(
  "reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    proposalId: text("proposal_id").notNull(),
    reporterHash: text("reporter_hash").notNull(),
    ipHash: text("ip_hash").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uniq_report").on(table.proposalId, table.reporterHash),
    index("idx_reports_proposal_ip").on(table.proposalId, table.ipHash),
  ],
);

export const rateLimits = sqliteTable(
  "rate_limits",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    action: text("action").notNull(),
    actorHash: text("actor_hash").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_rate_actor").on(table.action, table.actorHash, table.createdAt)],
);

export const guestbook = sqliteTable(
  "guestbook_entries",
  {
    id: text("id").primaryKey(),
    nickname: text("nickname").notNull(),
    message: text("message").notNull(),
    hidden: integer("hidden").notNull().default(0),
    /** pending | published | rejected — pending/rejected never appear in public reads. */
    status: text("status").notNull().default("published"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_guestbook_created").on(table.createdAt),
    index("idx_guestbook_status_created").on(table.status, table.createdAt),
  ],
);

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const featureKv = sqliteTable(
  "feature_kv",
  {
    featureId: text("feature_id").notNull(),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.featureId, table.key] })],
);

export const adminAudit = sqliteTable("admin_audit", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  action: text("action").notNull(),
  targetId: text("target_id"),
  detail: text("detail"),
  createdAt: text("created_at").notNull(),
});

/** Aggregate only: known ?ref= channel × KST calendar day. No per-person fields. */
export const referralVisits = sqliteTable(
  "referral_visits",
  {
    channel: text("channel").notNull(),
    dayKst: text("day_kst").notNull(),
    visitCount: integer("visit_count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.channel, table.dayKst] })],
);

/** Vote failure kind and time only. No IP, hash, proposal, or user agent. */
export const voteFailures = sqliteTable(
  "vote_failures",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("vote_failures_created_at").on(table.createdAt)],
);

/** One row per KST day. n is the cap counter so recording never scans vote_failures. */
export const voteFailureDays = sqliteTable("vote_failure_days", {
  dayKst: text("day_kst").primaryKey(),
  n: integer("n").notNull().default(0),
});
