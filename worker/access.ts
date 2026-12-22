import { secretsMatch } from "./crypto";
import { verifyAccessJwt } from "./accessJwt";
import type { AppContext } from "./http";

function presentedToken(c: AppContext): string {
  const authorization = c.req.header("authorization")?.trim() ?? "";
  if (authorization.toLowerCase().startsWith("bearer ")) return authorization.slice(7).trim();
  return c.req.header("x-admin-token")?.trim() ?? "";
}

export async function adminAccess(c: AppContext): Promise<{ ok: boolean; devBypass: boolean }> {
  if (c.env.ENVIRONMENT === "development" && c.env.ADMIN_DEV_BYPASS === "1") {
    return { ok: true, devBypass: true };
  }

  const expected = c.env.ADMIN_TOKEN?.trim() ?? "";
  const provided = presentedToken(c);
  if (expected && provided && (await secretsMatch(provided, expected))) {
    return { ok: true, devBypass: false };
  }

  const team = c.env.CF_ACCESS_TEAM_DOMAIN?.trim() ?? "";
  const audience = c.env.CF_ACCESS_AUD?.trim() ?? "";
  const jwt = c.req.header("cf-access-jwt-assertion")?.trim() ?? "";
  if (team && audience && jwt && (await verifyAccessJwt(jwt, team, audience))) {
    return { ok: true, devBypass: false };
  }

  return { ok: false, devBypass: false };
}
