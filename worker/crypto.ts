import type { MakeItPlzEnv } from "./env";
import { HttpError } from "./http";

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqualText(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}

export async function secretsMatch(provided: string, expected: string): Promise<boolean> {
  const [left, right] = await Promise.all([sha256(provided), sha256(expected)]);
  return timingSafeEqualText(left, right);
}

export function requireSalt(env: MakeItPlzEnv): string {
  if (env.IP_HASH_SALT) return env.IP_HASH_SALT;
  if (env.ENVIRONMENT === "development") return "makeitplz-dev-salt";
  throw new HttpError(500, "IP_HASH_SALT가 설정되지 않았어요.", "misconfigured");
}
