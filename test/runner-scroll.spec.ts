import { afterEach, describe, expect, it } from "vitest";
import {
  GUESTBOOK_PATH,
  bindPendingRunnerScroll,
  canDocumentFeatureLandingScroll,
  clearRunnerScrollRequest,
  clearRunnerScrollRequestFor,
  consumeDocumentFeatureLandingScroll,
  hasPendingRunnerScroll,
  hasPendingRunnerScrollFor,
  isModifiedNavigationClick,
  peekUnboundRunnerScroll,
  requestRunnerScroll,
  resetRunnerScrollForTests,
  routeChangeScrollAction,
  takePendingRunnerScroll,
} from "../src/lib/runnerScroll";

afterEach(() => {
  resetRunnerScrollForTests();
});

describe("runner scroll request", () => {
  it("stores and consumes a pending guestbook scroll request for one location", () => {
    expect(hasPendingRunnerScroll()).toBe(false);
    requestRunnerScroll();
    expect(peekUnboundRunnerScroll()).toBe(true);
    expect(bindPendingRunnerScroll(GUESTBOOK_PATH, "k-guest")).toBe(true);
    expect(hasPendingRunnerScrollFor("k-guest")).toBe(true);
    expect(takePendingRunnerScroll("k-guest")).toBe(true);
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(takePendingRunnerScroll("k-guest")).toBe(false);
  });

  it("clears a stale request so a later museum visit does not scroll", () => {
    requestRunnerScroll();
    clearRunnerScrollRequest();
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(takePendingRunnerScroll("later")).toBe(false);
  });

  it("keeps an unbound guestbook request when a mounted gallery location changes", () => {
    requestRunnerScroll();
    // Previous Gallery effect cleanup must not drop the in-flight request.
    clearRunnerScrollRequestFor("k-museum");
    expect(hasPendingRunnerScroll()).toBe(true);
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: GUESTBOOK_PATH,
        locationKey: "k-guestbook",
      }),
    ).toBe("guestbook-bind");
    expect(hasPendingRunnerScrollFor("k-guestbook")).toBe(true);
    expect(takePendingRunnerScroll("k-guestbook")).toBe(true);
  });

  it("ignores consumption when the bound location is no longer active", () => {
    requestRunnerScroll();
    bindPendingRunnerScroll(GUESTBOOK_PATH, "k1");
    expect(takePendingRunnerScroll("k2")).toBe(false);
    expect(hasPendingRunnerScrollFor("k1")).toBe(true);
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

describe("interrupted guestbook navigation", () => {
  it("clears the pending request and resets to top when plaza/museum nav interrupts", () => {
    resetRunnerScrollForTests({ documentLanding: true });
    requestRunnerScroll();
    expect(routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: GUESTBOOK_PATH,
      locationKey: "k-guestbook",
    })).toBe("guestbook-bind");
    expect(hasPendingRunnerScrollFor("k-guestbook")).toBe(true);

    // Leave before the form is ready — top-nav 광장.
    expect(routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: "/",
      locationKey: "k-plaza",
    })).toBe("reset-top");
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);

    // Later top-nav 박물관 must not inherit the abandoned guestbook scroll.
    expect(routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: "/gallery",
      locationKey: "k-museum",
    })).toBe("reset-top");
    expect(hasPendingRunnerScrollFor("k-museum")).toBe(false);
    expect(takePendingRunnerScroll("k-museum")).toBe(false);
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);
  });

  it("does not bind a pending request to a non-guestbook gallery path", () => {
    requestRunnerScroll();
    expect(bindPendingRunnerScroll("/gallery", "k-museum")).toBe(false);
    expect(peekUnboundRunnerScroll()).toBe(true);
    expect(routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: "/gallery",
      locationKey: "k-museum",
    })).toBe("reset-top");
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("preserves Back/Forward scroll and drops an unbound pending request", () => {
    requestRunnerScroll();
    expect(routeChangeScrollAction({
      navigationType: "POP",
      pathname: "/",
      locationKey: "k-back",
    })).toBe("pop-preserve");
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("allows a one-shot document deep-link landing until an SPA push", () => {
    resetRunnerScrollForTests({ documentLanding: true });
    expect(canDocumentFeatureLandingScroll(true)).toBe(true);
    consumeDocumentFeatureLandingScroll();
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);

    resetRunnerScrollForTests({ documentLanding: true });
    routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: "/gallery",
      locationKey: "k-nav",
    });
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);
  });
});
