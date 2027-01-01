import { afterEach, describe, expect, it } from "vitest";
import {
  clearRunnerScrollRequest,
  hasPendingRunnerScroll,
  isModifiedNavigationClick,
  requestRunnerScroll,
  takePendingRunnerScroll,
} from "../src/lib/runnerScroll";

afterEach(() => {
  clearRunnerScrollRequest();
});

describe("runner scroll request", () => {
  it("stores and consumes a pending guestbook scroll request", () => {
    expect(hasPendingRunnerScroll()).toBe(false);
    requestRunnerScroll();
    expect(hasPendingRunnerScroll()).toBe(true);
    expect(takePendingRunnerScroll()).toBe(true);
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(takePendingRunnerScroll()).toBe(false);
  });

  it("clears a stale request so a later museum visit does not scroll", () => {
    requestRunnerScroll();
    clearRunnerScrollRequest();
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(takePendingRunnerScroll()).toBe(false);
  });

  it("treats ctrl/cmd/shift/alt and non-primary clicks as modified navigation", () => {
    const base = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0 };
    expect(isModifiedNavigationClick(base)).toBe(false);
    expect(isModifiedNavigationClick({ ...base, ctrlKey: true })).toBe(true);
    expect(isModifiedNavigationClick({ ...base, metaKey: true })).toBe(true);
    expect(isModifiedNavigationClick({ ...base, shiftKey: true })).toBe(true);
    expect(isModifiedNavigationClick({ ...base, altKey: true })).toBe(true);
    expect(isModifiedNavigationClick({ ...base, button: 1 })).toBe(true);
  });
});
