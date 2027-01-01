-- Additive weekly-feature kit tables. feature_kv already exists in 0001
-- with value_json; do not rename or rewrite that column.

CREATE TABLE IF NOT EXISTS llm_spend (
  bucket TEXT PRIMARY KEY,
  call_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
