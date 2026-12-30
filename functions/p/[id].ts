import { eq } from "drizzle-orm";
import { shareDescription } from "../../shared/copy";
import { getDb } from "../../worker/db/client";
import { proposals } from "../../worker/db/schema";
import type { MakeItPlzEnv } from "../../worker/env";
import { renderSharePage } from "../../worker/app";
import { resolveOperatorMade } from "../../worker/services";

export const onRequest: PagesFunction<MakeItPlzEnv> = async (context) => {
  const raw = context.params.id;
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!id) return new Response("없는 제안이에요.", { status: 400 });
  const db = getDb(context.env.DB);
  const rows = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
  const row = rows[0];
  const origin = new URL(context.request.url).origin;
  if (!row || row.status === "blinded" || row.status === "pending") {
    return new Response("없는 제안이에요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const title = `${row.title} — MakeItPlz`;
  const operatorMade = await resolveOperatorMade(db, row);
  const description = shareDescription(row.proposerName, operatorMade);
  return new Response(renderSharePage(title, description, id, origin), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
};
