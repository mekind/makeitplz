const JWKS_TTL_MS = 60 * 60 * 1000;

interface Jwk {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  alg?: string;
}

interface JwtPayload {
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  email?: string;
}

let cached: { url: string; keys: Jwk[]; until: number } | null = null;

function teamHost(teamDomain: string): string | null {
  const trimmed = teamDomain.trim().replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(trimmed)) return null;
  const host = trimmed.includes(".") ? trimmed : `${trimmed}.cloudflareaccess.com`;
  if (!host.endsWith(".cloudflareaccess.com") || host === "cloudflareaccess.com") return null;
  return host;
}

function decodePart(part: string): Uint8Array {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function decodeJson<T>(part: string): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(decodePart(part))) as T;
  } catch {
    return null;
  }
}

async function loadKeys(url: string): Promise<Jwk[]> {
  if (cached && cached.url === url && cached.until > Date.now()) return cached.keys;
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) return [];
  const body = (await response.json().catch(() => null)) as { keys?: Jwk[] } | null;
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  if (keys.length > 0) cached = { url, keys, until: Date.now() + JWKS_TTL_MS };
  return keys;
}

function audienceMatches(aud: string | string[] | undefined, expected: string): boolean {
  if (typeof aud === "string") return aud === expected;
  return Array.isArray(aud) && aud.includes(expected);
}

export async function verifyAccessJwt(token: string, teamDomain: string, audience: string): Promise<boolean> {
  const host = teamHost(teamDomain);
  if (!host || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [headerPart, payloadPart, signaturePart] = parts;
  if (!headerPart || !payloadPart || !signaturePart) return false;
  const header = decodeJson<{ alg?: string; kid?: string }>(headerPart);
  const payload = decodeJson<JwtPayload>(payloadPart);
  if (!header || header.alg !== "RS256" || !payload) return false;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now) return false;
  if (typeof payload.nbf === "number" && payload.nbf > now + 30) return false;
  if (!audienceMatches(payload.aud, audience)) return false;

  try {
    const keys = await loadKeys(`https://${host}/cdn-cgi/access/certs`);
    const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA" && key.n && key.e);
    if (!jwk?.n || !jwk.e) return false;
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signature = decodePart(signaturePart);
    const data = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, data);
  } catch {
    return false;
  }
}
