import { cleanLine } from "../text";
import type { MakeItPlzEnv } from "../env";

export type KvOp = "get" | "increment" | "set";

export interface KvKeyRule {
  /** Exact key, or a pattern when `key` is omitted. */
  key?: string;
  pattern?: RegExp;
  ops: readonly KvOp[];
  /** Required when `set` is allowed. Must run cleanLine / sanitize. */
  validate?: (value: string) => string;
}

export interface FeatureManifest {
  id: string;
  /** `_template` is development-only. */
  publicInProduction: boolean;
  keys: readonly KvKeyRule[];
}

function lineValidator(max: number) {
  return (value: string) =>
    cleanLine(value, {
      min: 0,
      max,
      empty: "",
      long: `값은 ${max}자 이하로 적어 주세요.`,
      optional: true,
    });
}

/**
 * Server-side feature manifest. Public KV routes only allow declared keys
 * and ops. There is no generic public set.
 */
export const FEATURE_MANIFEST: readonly FeatureManifest[] = [
  {
    id: "_template",
    publicInProduction: false,
    keys: [{ key: "demo_counter", ops: ["get", "increment"] }],
  },
];

export function manifestById(id: string): FeatureManifest | undefined {
  return FEATURE_MANIFEST.find((item) => item.id === id);
}

export function isPublicFeatureApi(id: string, env: MakeItPlzEnv): boolean {
  const manifest = manifestById(id);
  if (!manifest) return false;
  // Fail closed: missing / unknown ENVIRONMENT hides non-public features (e.g. `_template`).
  if (!manifest.publicInProduction && env.ENVIRONMENT !== "development") return false;
  return true;
}

export function matchKvRule(featureId: string, key: string): KvKeyRule | undefined {
  const manifest = manifestById(featureId);
  if (!manifest) return undefined;
  return manifest.keys.find((rule) => {
    if (rule.key) return rule.key === key;
    if (rule.pattern) return rule.pattern.test(key);
    return false;
  });
}

export function ruleAllows(rule: KvKeyRule | undefined, op: KvOp): boolean {
  return Boolean(rule?.ops.includes(op));
}

/** Example helper for features that declare a settable string key. */
export const exampleLineValidator = lineValidator(40);
