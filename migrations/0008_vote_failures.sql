-- Vote failure kinds and timestamps only. No IP, hash, proposal, or user agent.
-- Additive: apply before relying on admin failure counts. Missing table must not change vote responses.
-- vote_failure_days is the daily cap. vote_failures(created_at) is for retention deletes and admin reads.

CREATE TABLE IF NOT EXISTS vote_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS vote_failures_created_at ON vote_failures(created_at);

CREATE TABLE IF NOT EXISTS vote_failure_days (
  day_kst TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);
