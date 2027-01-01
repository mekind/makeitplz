-- Additive security hardening. Safe on production D1 with existing rows.
-- votes.ip_hash: salted IP hash for per-proposal vote integrity (nullable for legacy rows).
-- proposals.approved_at: set when a proposal is publicly approved / published without review.

ALTER TABLE votes ADD COLUMN ip_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_votes_proposal_ip ON votes (proposal_id, ip_hash);

ALTER TABLE proposals ADD COLUMN approved_at TEXT;
