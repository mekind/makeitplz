import { DEFAULT_OG_IMAGE_PATH, PAGE_META, SITE_DESCRIPTION, SITE_TITLE } from "../shared/copy";
import type { MakeItPlzEnv } from "../worker/env";

const ASSET_EXT = /\.(?:js|mjs|css|map|png|jpe?g|svg|ico|webp|gif|json|txt|xml|webmanifest|woff2?)$/i;

type PageMeta = { title: string; description: string; path: string; status: number };

function matchPage(pathname: string): PageMeta {
  if (pathname === "/" || pathname === "") {
    return { ...PAGE_META.home, status: 200 };
  }
  if (pathname === "/gallery" || pathname.startsWith("/gallery/")) {
    return {
      ...PAGE_META.gallery,
      path: pathname.startsWith("/gallery/") ? pathname : PAGE_META.gallery.path,
      status: 200,
    };
  }
  if (pathname === "/hall") {
    return { ...PAGE_META.hall, status: 200 };
  }
  if (pathname === "/admin") {
    return { ...PAGE_META.admin, status: 200 };
  }
  return {
    path: pathname,
    title: "없는 주소 | MakeItPlz 만들어주세요",
    description: SITE_DESCRIPTION,
    status: 404,
  };
}

function rewriteMeta(html: string, meta: PageMeta, origin: string): string {
  const pageUrl = `${origin}${meta.path === "/" ? "/" : meta.path}`;
  const image = `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  let next = html;
  const replaceTag = (pattern: RegExp, replacement: string) => {
    next = next.replace(pattern, replacement);
  };
  replaceTag(/<title>[^<]*<\/title>/i, `<title>${meta.title}</title>`);
  replaceTag(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/i,
    `<meta name="description" content="${meta.description}" />`,
  );
  replaceTag(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i, `<link rel="canonical" href="${pageUrl}" />`);
  replaceTag(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i, `<meta property="og:url" content="${pageUrl}" />`);
  replaceTag(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:title" content="${meta.title}" />`,
  );
  replaceTag(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:description" content="${meta.description}" />`,
  );
  replaceTag(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/i, `<meta property="og:image" content="${image}" />`);
  replaceTag(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/i,
    `<meta name="twitter:title" content="${meta.title}" />`,
  );
  replaceTag(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/i,
    `<meta name="twitter:description" content="${meta.description}" />`,
  );
  if (!/<title>/i.test(next)) {
    next = next.replace(/<head[^>]*>/i, (open) => `${open}\n<title>${SITE_TITLE}</title>`);
  }
  return next;
}

function htmlHeaders(source: Headers): Headers {
  const headers = new Headers(source);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.delete("content-length");
  return headers;
}

/**
 * 화면 HTML 셸: /gallery·/hall 경로별 title/description/og:url,
 * 모르는 경로는 SPA 셸을 404로 반환합니다. /api·/p·정적 자산은 그대로 통과합니다.
 */
export const onRequest: PagesFunction<MakeItPlzEnv> = async (context) => {
  const url = new URL(context.request.url);
  const { pathname } = url;
  const method = context.request.method;
  const leaves =
    (method !== "GET" && method !== "HEAD") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/p/") ||
    ASSET_EXT.test(pathname);
  if (leaves) return context.next();

  const meta = matchPage(pathname);

  const fromAssets = async (): Promise<Response> => {
    const asset = await context.env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
    if (!asset.ok) {
      return new Response(method === "HEAD" ? null : asset.body, {
        status: asset.status,
        headers: asset.headers,
      });
    }
    const raw = await asset.text();
    const html = rewriteMeta(raw, meta, url.origin);
    return new Response(method === "HEAD" ? null : html, {
      status: meta.status,
      headers: htmlHeaders(asset.headers),
    });
  };

  // Vite proxy (non-production): still rewrite SPA HTML and force 404 for unknown paths.
  if (context.env.ENVIRONMENT !== "production") {
    const forwarded = await context.next();
    const contentType = forwarded.headers.get("content-type") ?? "";
    if (contentType.includes("text/html")) {
      const raw = await forwarded.text();
      if (raw.includes('id="root"') || raw.includes("id='root'")) {
        const html = rewriteMeta(raw, meta, url.origin);
        return new Response(method === "HEAD" ? null : html, {
          status: meta.status,
          headers: htmlHeaders(forwarded.headers),
        });
      }
    }
    if (forwarded.status !== 404) return forwarded;
    return fromAssets();
  }

  return fromAssets();
};
