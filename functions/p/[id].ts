import { eq } from "drizzle-orm";
import { DEFAULT_OG_IMAGE_PATH, PAGE_META, shareDescription, SITE_DESCRIPTION } from "../../shared/copy";
import { getDb } from "../../worker/db/client";
import { proposals } from "../../worker/db/schema";
import type { MakeItPlzEnv } from "../../worker/env";
import { renderSharePage } from "../../worker/app";
import { resolveOperatorMade } from "../../worker/services";

function htmlHeaders(source: Headers): Headers {
  const headers = new Headers(source);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.delete("content-length");
  return headers;
}

/**
 * Public proposals keep the share HTML shell.
 * Pending / missing / blinded serve the SPA shell with the same 404 body so an
 * owner with a local token can open /p/:id without leaking existence.
 */
export const onRequest: PagesFunction<MakeItPlzEnv> = async (context) => {
  const raw = context.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id) return new Response("없는 제안이에요.", { status: 400 });
  const db = getDb(context.env.DB);
  const rows = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
  const row = rows[0];
  const origin = new URL(context.request.url).origin;
  const url = new URL(context.request.url);

  if (row && row.status !== "blinded" && row.status !== "pending") {
    const title = `${row.title} — MakeItPlz`;
    const operatorMade = await resolveOperatorMade(db, row);
    const description = shareDescription(row.proposerName, operatorMade);
    return new Response(renderSharePage(title, description, id, origin), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=60",
      },
    });
  }

  const asset = await context.env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: "GET" }));
  if (!asset.ok) {
    return new Response("없는 제안이에요.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  const pageUrl = `${origin}/p/${id}`;
  const image = `${origin}${DEFAULT_OG_IMAGE_PATH}`;
  const title = PAGE_META.home.title;
  let html = await asset.text();
  html = html
    .replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/>/i, `<meta name="description" content="${SITE_DESCRIPTION}" />`)
    .replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i, `<link rel="canonical" href="${pageUrl}" />`)
    .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i, `<meta property="og:url" content="${pageUrl}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/i, `<meta property="og:title" content="${title}" />`)
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/i,
      `<meta property="og:description" content="${SITE_DESCRIPTION}" />`,
    )
    .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/i, `<meta property="og:image" content="${image}" />`);
  return new Response(html, {
    status: 404,
    headers: {
      ...Object.fromEntries(htmlHeaders(asset.headers).entries()),
      "cache-control": "no-store",
    },
  });
};
