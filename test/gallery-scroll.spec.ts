import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const gallery = readFileSync("src/pages/Gallery.tsx", "utf8");
const layout = readFileSync("src/components/Layout.tsx", "utf8");

describe("gallery runner scroll guards", () => {
  it("does not re-scroll when the visible card count changes", () => {
    expect(gallery).not.toMatch(/visible\.length/);
    expect(gallery).toMatch(/firstLanding/);
    expect(gallery).toMatch(/fromFooter/);
  });

  it("clears pending scroll requests on gallery unmount and non-gallery routes", () => {
    expect(gallery).toMatch(/clearRunnerScrollRequest\(\)/);
    expect(layout).toMatch(/clearRunnerScrollRequest\(\)/);
    expect(layout).toMatch(/!pathname\.startsWith\("\/gallery"\)/);
  });

  it("ignores modified guestbook footer clicks", () => {
    expect(layout).toMatch(/isModifiedNavigationClick\(event\)/);
  });
});
