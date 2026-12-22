import type { Context } from "hono";
import type { MakeItPlzEnv } from "./env";

export type AppEnv = {
  Bindings: MakeItPlzEnv;
};

export type AppContext = Context<AppEnv>;

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503,
    message: string,
    readonly code: string,
  ) {
    super(message);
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
