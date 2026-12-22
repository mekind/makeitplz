-- Query indexes, title dedupe, carry uniqueness, report IP hashes.
-- Apply after 0001_init.sql.

ALTER TABLE proposals ADD COLUMN title_norm TEXT;

UPDATE proposals
SET title_norm = lower(trim(title))
WHERE title_norm IS NULL OR title_norm = '';

-- Existing weeks may already contain duplicate titles from before this constraint.
-- Keep the earliest row and suffix later copies so the unique index can be created.
UPDATE proposals
SET title_norm = title_norm || '#' || id
WHERE id <> (
  SELECT keeper.id
  FROM proposals AS keeper
  WHERE keeper.week_id = proposals.week_id
    AND keeper.title_norm = proposals.title_norm
  ORDER BY keeper.created_at ASC, keeper.id ASC
  LIMIT 1
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_proposals_week_title
  ON proposals (week_id, title_norm);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_proposals_week_source
  ON proposals (week_id, source_proposal_id)
  WHERE source_proposal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_proposals_status_shipped
  ON proposals (status, shipped_at DESC);

CREATE INDEX IF NOT EXISTS idx_votes_voter_proposal
  ON votes (voter_hash, proposal_id);

ALTER TABLE reports ADD COLUMN ip_hash TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_reports_proposal_ip
  ON reports (proposal_id, ip_hash);
