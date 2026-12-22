-- MakeItPlz D1 schema. Source of truth for wrangler d1 migrations.
-- Drizzle models live in worker/db/schema.ts.

CREATE TABLE IF NOT EXISTS weeks (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  vote_deadline_at TEXT NOT NULL,
  ships_at TEXT NOT NULL,
  carry_processed INTEGER NOT NULL DEFAULT 0,
  finalized INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  week_id TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  proposer_name TEXT NOT NULL,
  status TEXT NOT NULL,
  impossible_reason TEXT,
  impossible_comment TEXT,
  vote_count INTEGER NOT NULL DEFAULT 0,
  carry_count INTEGER NOT NULL DEFAULT 0,
  carry_rank INTEGER,
  report_count INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  feature_id TEXT,
  source_proposal_id TEXT,
  created_at TEXT NOT NULL,
  shipped_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_proposals_week_status_votes
  ON proposals (week_id, status, vote_count DESC);

CREATE TABLE IF NOT EXISTS votes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (proposal_id, voter_hash)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id TEXT NOT NULL,
  reporter_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (proposal_id, reporter_hash)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  actor_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_actor
  ON rate_limits (action, actor_hash, created_at);

CREATE TABLE IF NOT EXISTS guestbook_entries (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  message TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_guestbook_created
  ON guestbook_entries (created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  "key" TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_kv (
  feature_id TEXT NOT NULL,
  "key" TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (feature_id, "key")
);

CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  target_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);
