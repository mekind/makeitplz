import { eq } from "drizzle-orm";
import { getDb } from "../../worker/db/client";
import { proposals } from "../../worker/db/schema";
import type { MakeItPlzEnv } from "../../worker/env";
import { renderSharePage } from "../../worker/app";

export const onRequest: PagesFunction<MakeItPlzEnv> = async (context) => {
  const raw = context.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id) return new Response("없는 제안이에요.", { status: 400 });
  const rows = await getDb(context.env.DB).select().from(proposals).where(eq(proposals.id, id)).limit(1);
  const row = rows[0];
  const origin = new URL(context.request.url).origin;
  if (!row || row.status === "blinded" || row.status === "pending") {
    return new Response("없는 제안이에요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const title = `${row.title} — MakeItPlz`;
  const description = `${row.proposerName} 님이 만들어달라고 했어요. 말만 해요. 일요일에 만들어요.`;
  return new Response(renderSharePage(title, description, id, origin), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
};
