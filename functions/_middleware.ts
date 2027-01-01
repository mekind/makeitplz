import { LOCAL_CSP, PRODUCTION_CSP } from "../worker/csp";

export const onRequest: PagesFunction = async (context) => {
  const response = await context.next();
  const headers = new Headers(response.headers);
  const host = new URL(context.request.url).hostname;
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  headers.set("Content-Security-Policy", local ? LOCAL_CSP : PRODUCTION_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (!local) {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
