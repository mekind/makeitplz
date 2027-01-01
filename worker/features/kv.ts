import {
  FEATURE_KV_MAX_KEYS,
  FEATURE_KV_VALUE_MAX_BYTES,
} from "../../shared/featureKit";
import { HttpError } from "../http";

const INTEGER_TEXT_SQL = `(
  (
    feature_kv.value_json GLOB '[0-9]*'
    AND feature_kv.value_json NOT GLOB '*[^0-9]*'
    AND (feature_kv.value_json = '0' OR feature_kv.value_json NOT GLOB '0*')
  )
  OR (
    feature_kv.value_json GLOB '-[1-9]*'
    AND substr(feature_kv.value_json, 2) NOT GLOB '*[^0-9]*'
  )
)`;

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function assertKvValueSize(value: string): void {
  if (utf8Bytes(value) > FEATURE_KV_VALUE_MAX_BYTES) {
    throw new HttpError(413, "저장할 값이 너무 커요.", "kv_too_large");
  }
}

function missingTable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /no such table:\s*feature_kv/i.test(message) || /no such column:\s*value_json/i.test(message);
}

export async function kvGet(
  d1: D1Database,
  featureId: string,
  key: string,
): Promise<string | null> {
  try {
    const row = await d1
      .prepare("SELECT value_json AS value FROM feature_kv WHERE feature_id = ? AND key = ?")
      .bind(featureId, key)
      .first<{ value: string }>();
    return row?.value ?? null;
  } catch (error) {
    if (missingTable(error)) throw new HttpError(503, "기능 저장소가 아직 준비되지 않았어요.", "kv_unavailable");
    throw error;
  }
}

export async function kvPut(
  d1: D1Database,
  featureId: string,
  key: string,
  value: string,
): Promise<string> {
  assertKvValueSize(value);
  const updatedAt = new Date().toISOString();
  try {
    const result = await d1
      .prepare(
        `INSERT INTO feature_kv (feature_id, key, value_json, updated_at)
         SELECT ?, ?, ?, ?
         WHERE (
           SELECT COUNT(*) FROM feature_kv WHERE feature_id = ?
         ) < ?
         OR EXISTS (
           SELECT 1 FROM feature_kv WHERE feature_id = ? AND key = ?
         )
         ON CONFLICT(feature_id, key) DO UPDATE SET
           value_json = excluded.value_json,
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
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (missingTable(error)) throw new HttpError(503, "기능 저장소가 아직 준비되지 않았어요.", "kv_unavailable");
    throw error;
  }
}

/** Atomically add exactly +1. Missing keys start at 0. */
export async function kvIncrement(
  d1: D1Database,
  featureId: string,
  key: string,
): Promise<number> {
  const updatedAt = new Date().toISOString();
  try {
    const result = await d1
      .prepare(
        `INSERT INTO feature_kv (feature_id, key, value_json, updated_at)
         SELECT ?, ?, ?, ?
         WHERE (
           SELECT COUNT(*) FROM feature_kv WHERE feature_id = ?
         ) < ?
         OR EXISTS (
           SELECT 1 FROM feature_kv WHERE feature_id = ? AND key = ?
         )
         ON CONFLICT(feature_id, key) DO UPDATE SET
           value_json = CAST(CAST(CAST(feature_kv.value_json AS INTEGER) + 1 AS INTEGER) AS TEXT),
           updated_at = excluded.updated_at
         WHERE ${INTEGER_TEXT_SQL}
         RETURNING value_json AS value`,
      )
      .bind(
        featureId,
        key,
        "1",
        updatedAt,
        featureId,
        FEATURE_KV_MAX_KEYS,
        featureId,
        key,
      )
      .first<{ value: string }>();

    if (!result) {
      const existing = await kvGet(d1, featureId, key);
      if (existing !== null) {
        throw new HttpError(409, "이 키는 숫자로 늘릴 수 없어요.", "kv_not_numeric");
      }
      throw new HttpError(409, "이 기능에 저장할 수 있는 키 개수를 넘었어요.", "kv_key_limit");
    }
    const next = Number(result.value);
    if (!Number.isFinite(next) || !Number.isInteger(next)) {
      throw new HttpError(409, "이 키는 숫자로 늘릴 수 없어요.", "kv_not_numeric");
    }
    return next;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (missingTable(error)) throw new HttpError(503, "기능 저장소가 아직 준비되지 않았어요.", "kv_unavailable");
    throw error;
  }
}
