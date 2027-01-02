import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NEEDLES = ["github", "mekind"];
const DIST_NEEDLES = ["ADMIN_TOKEN", "ADMIN_DEV_BYPASS", "Access JWT", "ENVIRONMENT="];
const SKIP_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".mp4",
  ".webm",
  ".wasm",
]);

/**
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function findForbiddenMentions(root) {
  const hits = [];
  await walk(root, hits);
  return hits;
}

/**
 * @param {string} target
 * @param {string[]} hits
 */
async function walk(target, hits) {
  const info = await stat(target);
  if (info.isFile()) {
    await scanFile(target, hits);
    return;
  }
  if (!info.isDirectory()) return;
  const entries = await readdir(target, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) {
      await walk(full, hits);
      continue;
    }
    if (entry.isFile()) await scanFile(full, hits);
  }
}

/**
 * @param {string} file
 * @param {string[]} hits
 */
async function scanFile(file, hits) {
  if (SKIP_EXT.has(path.extname(file).toLowerCase())) return;
  const text = (await readFile(file)).toString("utf8");
  const lower = text.toLowerCase();
  for (const needle of NEEDLES) {
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(needle, from);
      if (at === -1) break;
      const line = text.slice(0, at).split("\n").length;
      hits.push(`${file}:${line}: ${needle}`);
      from = at + needle.length;
    }
  }
  if (isDistFile(file)) {
    for (const needle of DIST_NEEDLES) {
      let from = 0;
      while (from < text.length) {
        const at = text.indexOf(needle, from);
        if (at === -1) break;
        const line = text.slice(0, at).split("\n").length;
        hits.push(`${file}:${line}: ${needle}`);
        from = at + needle.length;
      }
    }
  }
}

/**
 * @param {string} file
 */
function isDistFile(file) {
  const normalized = file.split(path.sep).join("/");
  return normalized === "dist" || normalized.startsWith("dist/") || normalized.includes("/dist/");
}

async function main() {
  const roots = process.argv.slice(2);
  const targets = roots.length > 0 ? roots : ["dist"];
  const hits = [];
  for (const target of targets) {
    try {
      await stat(target);
    } catch {
      console.error(`missing: ${target}`);
      process.exit(1);
    }
    hits.push(...(await findForbiddenMentions(target)));
  }
  if (hits.length > 0) {
    console.error(hits.join("\n"));
    process.exit(1);
  }
  console.log(`ok: ${targets.join(", ")}`);
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invoked === import.meta.url || fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  await main();
}
