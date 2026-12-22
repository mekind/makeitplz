import app from "../../worker/app";
import type { MakeItPlzEnv } from "../../worker/env";

export const onRequest: PagesFunction<MakeItPlzEnv> = (context) => {
  return app.fetch(context.request, context.env, {
    waitUntil: (promise) => context.waitUntil(promise),
    passThroughOnException: () => context.passThroughOnException(),
    props: {},
  });
};
