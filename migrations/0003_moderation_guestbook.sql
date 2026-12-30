-- Guestbook approval status + reframe existing Week 0 / launch seed rows.
-- Default require_approval stays OFF (settings require_approval = '0').
-- Apply to production D1 before deploying code that reads guestbook.status.

ALTER TABLE guestbook_entries ADD COLUMN status TEXT NOT NULL DEFAULT 'published';

CREATE INDEX IF NOT EXISTS idx_guestbook_status_created ON guestbook_entries (status, created_at);

-- Existing rows (if any) are already published via DEFAULT.
-- Reframe seed history so fake nicknames / invented vote counts never look real.
UPDATE proposals
SET proposer_name = '운영자', vote_count = 0
WHERE id IN ('seed-pomodoro', 'seed-pixel-pet', 'seed-guestbook')
   OR id LIKE 'seed-candidate-%';
