import { describe, expect, it } from "vitest";
import { parseFeatureStatus } from "../src/lib/featureStatus";

describe("parseFeatureStatus", () => {
  it("accepts a well-formed off array", () => {
    expect(parseFeatureStatus({ off: ["w00-pixel-pet"] })).toEqual({
      ok: true,
      off: ["w00-pixel-pet"],
    });
  });

  it("fails closed when off is missing or the wrong type", () => {
    expect(parseFeatureStatus({}).ok).toBe(false);
    expect(parseFeatureStatus({ off: null }).ok).toBe(false);
    expect(parseFeatureStatus({ off: "w00-pixel-pet" }).ok).toBe(false);
    expect(parseFeatureStatus({ off: [1, 2] }).ok).toBe(false);
    expect(parseFeatureStatus(null).ok).toBe(false);
    expect(parseFeatureStatus(undefined).ok).toBe(false);
  });
});
