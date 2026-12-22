import type { MakeItPlzEnv } from "../worker/env";

const ASSET_EXT = /\.(?:js|mjs|css|map|png|jpe?g|svg|ico|webp|gif|json|txt|xml|webmanifest|woff2?)$/i;

/**
 * Pages가 `/* /index.html 200` 스플랫을 무한 루프로 보고 버리기 때문에,
 * 파일이 없는 화면 주소는 여기서 index.html을 돌려줍니다.
 * 로컬 `pages dev --proxy`에서는 Vite가 먼저 응답하고, 404일 때만 정적 index로 내려갑니다.
 */
export const onRequest: PagesFunction<MakeItPlzEnv> = async (context) => {
  const url = new URL(context.request.url);
  const { pathname } = url;
  const method = context.request.method;
  const leaves = (method !== "GET" && method !== "HEAD") || pathname.startsWith("/api") || pathname.startsWith("/p/") || ASSET_EXT.test(pathname);
  if (leaves) return context.next();

  if (context.env.ENVIRONMENT !== "production") {
    const forwarded = await context.next();
    if (forwarded.status !== 404) return forwarded;
  }

  const asset = await context.env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
  const headers = new Headers(asset.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.delete("content-length");
  return new Response(method === "HEAD" ? null : asset.body, {
    status: asset.ok ? 200 : asset.status,
    headers,
  });
};
