import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const NEEDLES = ["github", "mekind"];
const SKIP = /\.(png|jpe?g|webp|gif|ico|woff2?|ttf|otf|mp4|webm|wasm)$/i;
const SITE_PATHS = ["src", "shared", "functions", "worker", "public", "index.html"];

function findForbiddenMentions(target: string, hits: string[]): void {
  const info = statSync(target);
  if (!info.isDirectory()) {
    scanFile(target, hits);
    return;
  }
  for (const name of readdirSync(target)) {
    findForbiddenMentions(join(target, name), hits);
  }
}

function scanFile(file: string, hits: string[]): void {
  if (SKIP.test(file)) return;
  const text = readFileSync(file, "utf8");
  const lower = text.toLowerCase();
  for (const needle of NEEDLES) {
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(needle, from);
      if (at === -1) break;
      hits.push(`${file}:${text.slice(0, at).split("\n").length}`);
      from = at + needle.length;
    }
  }
}

describe("site copy has no repository mentions", () => {
  it("keeps github and mekind out of the shipped site sources and functions", () => {
    const hits: string[] = [];
    for (const relative of SITE_PATHS) findForbiddenMentions(join(ROOT, relative), hits);
    expect(hits).toEqual([]);
  });
});
