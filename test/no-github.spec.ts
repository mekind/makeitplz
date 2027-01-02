import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const NEEDLES = ["github", "mekind"];
const CLIENT_NEEDLES = ["ADMIN_TOKEN", "ADMIN_DEV_BYPASS", "Access JWT", "ENVIRONMENT="];
const SKIP = /\.(png|jpe?g|webp|gif|ico|woff2?|ttf|otf|mp4|webm|wasm)$/i;
const SITE_PATHS = ["src", "shared", "functions", "worker", "public", "index.html"];
const CLIENT_PATHS = ["src", "shared", "public", "index.html"];

function findForbiddenMentions(target: string, hits: string[], needles: string[], ignoreCase: boolean): void {
  const info = statSync(target);
  if (!info.isDirectory()) {
    scanFile(target, hits, needles, ignoreCase);
    return;
  }
  for (const name of readdirSync(target)) {
    findForbiddenMentions(join(target, name), hits, needles, ignoreCase);
  }
}

function scanFile(file: string, hits: string[], needles: string[], ignoreCase: boolean): void {
  if (SKIP.test(file)) return;
  const text = readFileSync(file, "utf8");
  const haystack = ignoreCase ? text.toLowerCase() : text;
  for (const needle of needles) {
    const target = ignoreCase ? needle.toLowerCase() : needle;
    let from = 0;
    while (from < haystack.length) {
      const at = haystack.indexOf(target, from);
      if (at === -1) break;
      hits.push(`${file}:${text.slice(0, at).split("\n").length}`);
      from = at + target.length;
    }
  }
}

describe("site copy has no repository mentions", () => {
  it("keeps github and mekind out of the shipped site sources and functions", () => {
    const hits: string[] = [];
    for (const relative of SITE_PATHS) findForbiddenMentions(join(ROOT, relative), hits, NEEDLES, true);
    expect(hits).toEqual([]);
  });

  it("keeps admin auth names out of the client bundle sources", () => {
    const hits: string[] = [];
    for (const relative of CLIENT_PATHS) findForbiddenMentions(join(ROOT, relative), hits, CLIENT_NEEDLES, false);
    expect(hits).toEqual([]);
  });
});
