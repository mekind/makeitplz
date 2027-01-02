-- Vote failure kinds and timestamps only. No IP, hash, proposal, or user agent.
-- Additive: apply before relying on admin failure counts. Missing table must not change vote responses.

CREATE TABLE IF NOT EXISTS vote_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL
);
