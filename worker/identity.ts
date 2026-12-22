import { getCookie, setCookie } from "hono/cookie";
import { requireSalt, sha256 } from "./crypto";
import type { AppContext } from "./http";

export function clientIp(c: AppContext): string {
  return c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function ipHash(c: AppContext): Promise<string> {
  return sha256(`ip:${clientIp(c)}:${requireSalt(c.env)}`);
}

export async function ensureVoter(c: AppContext): Promise<string> {
  let voterId = getCookie(c, "mip_voter");
  if (!voterId || !/^[\w-]{16,80}$/.test(voterId)) {
    voterId = crypto.randomUUID();
    setCookie(c, "mip_voter", voterId, {
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      maxAge: 60 * 60 * 24 * 400,
      secure: new URL(c.req.url).protocol === "https:",
    });
  }
  return sha256(`voter:${voterId}:${requireSalt(c.env)}`);
}
