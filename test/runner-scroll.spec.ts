import { afterEach, describe, expect, it, vi } from "vitest";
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
  peekSavedScrollPosition,
  peekUnboundRunnerScroll,
  rememberScrollPosition,
  requestRunnerScroll,
  resetRunnerScrollForTests,
  restoreScrollWhenReady,
  routeChangeScrollAction,
  takePendingRunnerScroll,
  topLevelSection,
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
        previousPathname: "/gallery/w00-pomodoro",
        previousLocationKey: "k-museum",
        scrollY: 240,
      }),
    ).toEqual({ type: "guestbook-bind" });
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

describe("top-level section scroll policy", () => {
  it("groups all /gallery paths as one museum section", () => {
    expect(topLevelSection("/")).toBe("plaza");
    expect(topLevelSection("/gallery")).toBe("gallery");
    expect(topLevelSection("/gallery/w00-pomodoro")).toBe("gallery");
    expect(topLevelSection("/gallery/w00-guestbook")).toBe("gallery");
    expect(topLevelSection("/hall")).toBe("hall");
  });

  it("keeps scroll when switching museum features", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery/w00-guestbook",
        locationKey: "k-b",
        previousPathname: "/gallery/w00-pomodoro",
        previousLocationKey: "k-a",
        scrollY: 360,
      }),
    ).toEqual({ type: "preserve" });
    expect(peekSavedScrollPosition("k-a")).toBe(360);
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("resets to top only when the top-level section changes", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-museum",
        previousPathname: "/",
        previousLocationKey: "k-plaza",
        scrollY: 600,
      }),
    ).toEqual({ type: "reset-top" });
    expect(peekSavedScrollPosition("k-plaza")).toBe(600);
  });
});

describe("interrupted guestbook navigation", () => {
  it("clears the pending request and resets to top when plaza/museum nav interrupts", () => {
    resetRunnerScrollForTests({ documentLanding: true });
    requestRunnerScroll();
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: GUESTBOOK_PATH,
        locationKey: "k-guestbook",
        previousPathname: "/",
        previousLocationKey: "k-plaza",
        scrollY: 80,
      }),
    ).toEqual({ type: "guestbook-bind" });
    expect(hasPendingRunnerScrollFor("k-guestbook")).toBe(true);

    // Leave before the form is ready — top-nav 광장.
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/",
        locationKey: "k-plaza-2",
        previousPathname: GUESTBOOK_PATH,
        previousLocationKey: "k-guestbook",
        scrollY: 500,
      }),
    ).toEqual({ type: "reset-top" });
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);

    // Later top-nav 박물관 must not inherit the abandoned guestbook scroll.
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-museum",
        previousPathname: "/",
        previousLocationKey: "k-plaza-2",
        scrollY: 0,
      }),
    ).toEqual({ type: "reset-top" });
    expect(hasPendingRunnerScrollFor("k-museum")).toBe(false);
    expect(takePendingRunnerScroll("k-museum")).toBe(false);
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);
  });

  it("does not bind a pending request to a non-guestbook gallery path", () => {
    requestRunnerScroll();
    expect(bindPendingRunnerScroll("/gallery", "k-museum")).toBe(false);
    expect(peekUnboundRunnerScroll()).toBe(true);
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-museum",
        previousPathname: "/",
        previousLocationKey: "k-plaza",
        scrollY: 10,
      }),
    ).toEqual({ type: "reset-top" });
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
      previousPathname: "/",
      previousLocationKey: "k-home",
      scrollY: 0,
    });
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);
  });
});

describe("browser Back scroll restore", () => {
  it("restores the saved scrollY for a POP to the same location.key", () => {
    rememberScrollPosition("k-plaza", 600);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/",
        locationKey: "k-plaza",
      }),
    ).toEqual({ type: "pop-restore", y: 600 });
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("leaves the browser default when no saved entry exists", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/hall",
        locationKey: "k-unknown",
      }),
    ).toEqual({ type: "pop-default" });
  });

  it("clears guestbook pending on POP so nothing else scrolls", () => {
    requestRunnerScroll();
    bindPendingRunnerScroll(GUESTBOOK_PATH, "k-guest");
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/",
        locationKey: "k-plaza",
      }),
    ).toEqual({ type: "pop-default" });
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("retries restore until the page is tall enough, then stops", () => {
    let height = 200;
    const scrolled: number[] = [];
    const queue: Array<() => void> = [];
    const cancel = restoreScrollWhenReady(600, {
      maxTries: 5,
      getScrollHeight: () => height,
      getViewportHeight: () => 100,
      scrollTo: (top) => scrolled.push(top),
      schedule: (fn) => {
        queue.push(fn);
        return queue.length;
      },
      cancel: vi.fn(),
    });

    expect(queue).toHaveLength(1);
    queue.shift()!();
    expect(scrolled).toEqual([]);

    height = 900;
    queue.shift()!();
    expect(scrolled).toEqual([600]);
    cancel();
  });

  it("saves the page left by Back so Forward can restore it", () => {
    rememberScrollPosition("k-plaza", 600);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/",
        locationKey: "k-plaza",
        previousPathname: "/gallery",
        previousLocationKey: "k-museum",
        scrollY: 240,
      }),
    ).toEqual({ type: "pop-restore", y: 600 });
    expect(peekSavedScrollPosition("k-museum")).toBe(240);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "k-museum",
      }),
    ).toEqual({ type: "pop-restore", y: 240 });
  });

  it("remembers scroll before leaving on PUSH and restores it on Back", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-museum",
        previousPathname: "/",
        previousLocationKey: "k-plaza",
        scrollY: 600,
      }),
    ).toEqual({ type: "reset-top" });

    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/hall",
        locationKey: "k-hall",
        previousPathname: "/gallery",
        previousLocationKey: "k-museum",
        scrollY: 240,
      }),
    ).toEqual({ type: "reset-top" });

    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "k-museum",
      }),
    ).toEqual({ type: "pop-restore", y: 240 });

    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/",
        locationKey: "k-plaza",
      }),
    ).toEqual({ type: "pop-restore", y: 600 });
  });
});
