import {
  FEATURE_KV_MAX_KEYS,
  FEATURE_KV_VALUE_MAX_BYTES,
} from "../../shared/featureKit";
import { HttpError } from "../http";

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function assertKvValueSize(value: string): void {
  if (utf8Bytes(value) > FEATURE_KV_VALUE_MAX_BYTES) {
    throw new HttpError(413, "저장할 값이 너무 커요.", "kv_too_large");
  }
}

export async function kvGet(
  d1: D1Database,
  featureId: string,
  key: string,
): Promise<string | null> {
  const row = await d1
    .prepare("SELECT value FROM feature_kv WHERE feature_id = ? AND key = ?")
    .bind(featureId, key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

/**
 * Upsert a KV value. Enforces value size and per-feature key count in one
 * conditional INSERT so parallel creates cannot exceed the cap.
 */
export async function kvPut(
  d1: D1Database,
  featureId: string,
  key: string,
  value: string,
): Promise<string> {
  assertKvValueSize(value);
  const updatedAt = new Date().toISOString();
  const result = await d1
    .prepare(
      `INSERT INTO feature_kv (feature_id, key, value, updated_at)
       SELECT ?, ?, ?, ?
       WHERE (
         SELECT COUNT(*) FROM feature_kv WHERE feature_id = ?
       ) < ?
       OR EXISTS (
         SELECT 1 FROM feature_kv WHERE feature_id = ? AND key = ?
       )
       ON CONFLICT(feature_id, key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
    )
    .bind(
      featureId,
      key,
      value,
      updatedAt,
      featureId,
      FEATURE_KV_MAX_KEYS,
      featureId,
      key,
    )
    .run();

  if (!result.meta.changes) {
    throw new HttpError(409, "이 기능에 저장할 수 있는 키 개수를 넘었어요.", "kv_key_limit");
  }
  return value;
}

/**
 * Atomically add `delta` to a numeric KV value (stored as text).
 * Missing keys start at 0. Uses a single INSERT…ON CONFLICT statement.
 */
export async function kvIncrement(
  d1: D1Database,
  featureId: string,
  key: string,
  delta = 1,
): Promise<number> {
  if (!Number.isFinite(delta) || !Number.isInteger(delta)) {
    throw new HttpError(400, "증가값은 정수여야 해요.", "invalid");
  }
  const updatedAt = new Date().toISOString();
  const initial = String(delta);
  assertKvValueSize(initial);

  const result = await d1
    .prepare(
      `INSERT INTO feature_kv (feature_id, key, value, updated_at)
       SELECT ?, ?, ?, ?
       WHERE (
         SELECT COUNT(*) FROM feature_kv WHERE feature_id = ?
       ) < ?
       OR EXISTS (
         SELECT 1 FROM feature_kv WHERE feature_id = ? AND key = ?
       )
       ON CONFLICT(feature_id, key) DO UPDATE SET
         value = CAST(CAST(CAST(feature_kv.value AS INTEGER) + CAST(? AS INTEGER) AS INTEGER) AS TEXT),
         updated_at = excluded.updated_at
       RETURNING value`,
    )
    .bind(
      featureId,
      key,
      initial,
      updatedAt,
      featureId,
      FEATURE_KV_MAX_KEYS,
      featureId,
      key,
      delta,
    )
    .first<{ value: string }>();

  if (!result) {
    throw new HttpError(409, "이 기능에 저장할 수 있는 키 개수를 넘었어요.", "kv_key_limit");
  }
  const next = Number(result.value);
  if (!Number.isFinite(next)) {
    throw new HttpError(409, "이 키는 숫자로 늘릴 수 없어요.", "kv_not_numeric");
  }
  return next;
}
