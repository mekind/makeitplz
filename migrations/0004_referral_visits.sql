-- Aggregate referral visits by known ?ref= channel and KST calendar day.
-- Additive only: no changes to existing tables. Apply before deploying referral code.

CREATE TABLE IF NOT EXISTS referral_visits (
  channel TEXT NOT NULL,
  day_kst TEXT NOT NULL,
  visit_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (channel, day_kst)
);

CREATE INDEX IF NOT EXISTS idx_referral_visits_day
  ON referral_visits (day_kst);
