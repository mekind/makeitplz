import type { Context } from "hono";
import type { MakeItPlzEnv } from "./env";

export type AppEnv = {
  Bindings: MakeItPlzEnv;
  Variables: {
    featureSettingsCache?: Map<string, string | null>;
    featureId?: string;
  };
};

export type AppContext = Context<AppEnv>;

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 429 | 500 | 503,
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

/** Internal failure tagged with a rollover/service step name for logs and JSON. */
export class StepError extends Error {
  constructor(
    readonly step: string,
    cause: unknown,
  ) {
    const message = cause instanceof Error ? cause.message : String(cause);
    super(message, cause instanceof Error ? { cause } : undefined);
    this.name = "StepError";
  }
}

export function logStepError(step: string, error: unknown): void {
  const cause = error instanceof Error ? error : new Error(String(error));
  const root = cause instanceof StepError && cause.cause instanceof Error ? cause.cause : cause;
  console.error(
    JSON.stringify({
      level: "error",
      step,
      name: root.name,
      message: root.message,
    }),
  );
}

export async function withStep<T>(step: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError || error instanceof StepError) throw error;
    logStepError(step, error);
    throw new StepError(step, error);
  }
}

export async function readJson(c: AppContext): Promise<Record<string, unknown>> {
  const length = Number(c.req.header("content-length") ?? "0");
  if (Number.isFinite(length) && length > 8_000) {
    throw new HttpError(413, "내용이 너무 길어요.", "too_large");
  }
  let data: unknown;
  try {
    data = await c.req.json();
  } catch {
    throw new HttpError(400, "본문을 읽지 못했어요.", "invalid_json");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError(400, "본문 형식을 확인해 주세요.", "invalid_json");
  }
  return data as Record<string, unknown>;
}

export function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value : "";
}
