-- Weekly feature kit: normalize feature_kv value column.
-- 0001_init already created feature_kv with value_json; rename to `value`
-- so the kit contract is (feature_id, key, value, updated_at).

ALTER TABLE feature_kv RENAME COLUMN value_json TO value;
