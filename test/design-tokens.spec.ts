import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const FEATURES = join(ROOT, "src/features");
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const RGB = /\brgba?\(/;
const ALLOW = new Set(["_template"]);

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (ALLOW.has(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) out.push(...walk(path));
    else if (/\.(tsx|ts|css)$/.test(name)) out.push(path);
  }
  return out;
}

function isEscaped(file: string, line: string): boolean {
  if (file.includes(".canvas.")) return true;
  if (line.includes("design-tokens:allow-hex")) return true;
  return false;
}

describe("design tokens guard", () => {
  it("keeps feature modules free of hardcoded colors", () => {
    const offenders: string[] = [];
    for (const file of walk(FEATURES)) {
      const text = readFileSync(file, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, index) => {
        if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*") || line.trimStart().startsWith("/*")) return;
        if (isEscaped(file, line)) return;
        if (HEX.test(line) || RGB.test(line)) {
          offenders.push(`${relative(ROOT, file)}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("exposes the token source of truth", () => {
    const tokens = readFileSync(join(ROOT, "src/styles/tokens.css"), "utf8");
    expect(tokens).toContain("--mip-bg:");
    expect(tokens).toContain("--mip-accent:");
    expect(tokens).toContain("--mip-lead:");
    expect(tokens).toContain('html[data-theme="dark"]');
  });

  it("documents an escape hatch for canvas / allow-hex", () => {
    const source = readFileSync(join(ROOT, "test/design-tokens.spec.ts"), "utf8");
    expect(source).toContain(".canvas.");
    expect(source).toContain("design-tokens:allow-hex");
  });
});
