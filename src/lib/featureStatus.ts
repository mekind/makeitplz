/** Parse `/api/f/status` body. Malformed payloads fail closed. */

export type FeatureStatusResult =
  | { ok: true; off: string[] }
  | { ok: false; off: [] };

export function parseFeatureStatus(data: unknown): FeatureStatusResult {
  if (!data || typeof data !== "object") return { ok: false, off: [] };
  const off = (data as { off?: unknown }).off;
  if (!Array.isArray(off) || off.some((id) => typeof id !== "string")) {
    return { ok: false, off: [] };
  }
  return { ok: true, off };
}
