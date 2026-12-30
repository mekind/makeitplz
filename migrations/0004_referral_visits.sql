-- Aggregate referral visits by known ?ref= channel and KST calendar day.
-- Additive only: no changes to existing tables. Apply before deploying referral code.
-- Primary key (channel, day_kst) is enough for this tiny table — no secondary index.

CREATE TABLE IF NOT EXISTS referral_visits (
  channel TEXT NOT NULL,
  day_kst TEXT NOT NULL,
  visit_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (channel, day_kst)
);
