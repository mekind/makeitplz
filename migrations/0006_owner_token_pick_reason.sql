-- Additive. Safe on production D1 with existing rows.
-- proposals.owner_token_hash: SHA-256 of a one-time owner token for pending self-view.
-- proposals.pick_reason: short public reason when an operator resolves a close/tie pick.

ALTER TABLE proposals ADD COLUMN owner_token_hash TEXT;
ALTER TABLE proposals ADD COLUMN pick_reason TEXT;
