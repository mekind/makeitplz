import type { MakeItPlzEnv } from "./env";
import { HttpError } from "./http";

interface Siteverify {
  success?: boolean;
  hostname?: string;
}

export async function verifyTurnstile(env: MakeItPlzEnv, token: string, ip: string): Promise<void> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  if (!secret) {
    if (env.ENVIRONMENT === "development") return;
    throw new HttpError(503, "보안 확인이 아직 설정되지 않았어요.", "turnstile_unconfigured");
  }
  if (!token) throw new HttpError(400, "로봇이 아닌지 확인해 주세요.", "turnstile_required");

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", token);
  if (ip && ip !== "local") body.set("remoteip", ip);

  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new HttpError(503, "보안 확인 서버에 연결하지 못했어요.", "turnstile_unavailable");
  }

  const data = (await response.json().catch(() => null)) as Siteverify | null;
  if (!data?.success) throw new HttpError(400, "보안 확인에 실패했어요. 다시 시도해 주세요.", "turnstile_failed");

  const expectedHost = env.TURNSTILE_HOSTNAME?.trim().toLowerCase() ?? "";
  if (expectedHost && (data.hostname ?? "").toLowerCase() !== expectedHost) {
    throw new HttpError(400, "보안 확인에 실패했어요. 다시 시도해 주세요.", "turnstile_failed");
  }
}
