import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GUESTBOOK_PATH,
  bindPendingRunnerScroll,
  canDocumentFeatureLandingScroll,
  carryScrollPosition,
  clearRunnerScrollRequest,
  clearRunnerScrollRequestFor,
  consumeDocumentFeatureLandingScroll,
  hasPendingRunnerScroll,
  hasPendingRunnerScrollFor,
  installScrollRecorder,
  isModifiedNavigationClick,
  isRecordingScroll,
  markRouteScrollHandled,
  pauseScrollRecording,
  peekSavedScrollHeight,
  peekSavedScrollPosition,
  peekUnboundRunnerScroll,
  recordSettledScroll,
  rememberScrollPosition,
  requestRunnerScroll,
  resetRunnerScrollForTests,
  restoreScrollWhenReady,
  resumeScrollRecording,
  routeChangeScrollAction,
  setActiveScrollKey,
  shouldPauseRecordingOnPop,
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
    clearRunnerScrollRequestFor("k-museum");
    expect(hasPendingRunnerScroll()).toBe(true);
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: GUESTBOOK_PATH,
        locationKey: "k-guestbook",
        previousPathname: "/gallery/w00-pomodoro",
        previousLocationKey: "k-museum",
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
      }),
    ).toEqual({ type: "preserve" });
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
      }),
    ).toEqual({ type: "reset-top" });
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
      }),
    ).toEqual({ type: "guestbook-bind" });
    expect(hasPendingRunnerScrollFor("k-guestbook")).toBe(true);

    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/",
        locationKey: "k-plaza-2",
        previousPathname: GUESTBOOK_PATH,
        previousLocationKey: "k-guestbook",
      }),
    ).toEqual({ type: "reset-top" });
    expect(hasPendingRunnerScroll()).toBe(false);
    expect(canDocumentFeatureLandingScroll(true)).toBe(false);

    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-museum",
        previousPathname: "/",
        previousLocationKey: "k-plaza-2",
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
    ).toEqual({ type: "pop-restore", y: 600, h: 0 });
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("restores the top when a POP has no saved entry", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/hall",
        locationKey: "k-unknown",
      }),
    ).toEqual({ type: "pop-restore", y: 0, h: 0 });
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
    ).toEqual({ type: "pop-restore", y: 0, h: 0 });
    expect(hasPendingRunnerScroll()).toBe(false);
  });

  it("carries a preserved offset onto the next location.key", () => {
    rememberScrollPosition("k-pomodoro", 180);
    carryScrollPosition("k-pomodoro", "k-pet");
    expect(peekSavedScrollPosition("k-pet")).toBe(180);
  });

  it("does not copy a stale offset onto a hash entry, and records the settled Y", () => {
    rememberScrollPosition("k-gallery", 240);
    rememberScrollPosition("default", 57);
    setActiveScrollKey("default");
    resumeScrollRecording();
    recordSettledScroll("default");
    expect(peekSavedScrollPosition("default")).not.toBe(240);

    pauseScrollRecording();
    rememberScrollPosition("default", 57);
    recordSettledScroll("default");
    expect(peekSavedScrollPosition("default")).toBe(57);
  });

  it("does not overwrite a saved offset from a navigation-time scrollY", () => {
    rememberScrollPosition("k-plaza", 600);
    routeChangeScrollAction({
      navigationType: "PUSH",
      pathname: "/gallery",
      locationKey: "k-museum",
      previousPathname: "/",
      previousLocationKey: "k-plaza",
    });
    expect(peekSavedScrollPosition("k-plaza")).toBe(600);
  });

  it("retries restore until the page is tall enough and the scroll sticks", () => {
    let height = 200;
    let y = 0;
    const scrolled: number[] = [];
    const queue: Array<() => void> = [];
    const cancel = restoreScrollWhenReady(600, {
      getScrollHeight: () => height,
      getViewportHeight: () => 100,
      getScrollY: () => y,
      scrollTo: (top) => {
        scrolled.push(top);
        y = top;
      },
      schedule: (fn) => {
        queue.push(fn);
        return queue.length;
      },
      cancel: vi.fn(),
      now: () => 0,
    });

    expect(queue).toHaveLength(1);
    queue.shift()!();
    expect(scrolled).toEqual([]);

    height = 900;
    queue.shift()!();
    expect(scrolled).toEqual([600]);
    expect(queue.length).toBeGreaterThan(0);
    cancel();
  });

  it("keeps the saved offset when restore ends before the page is tall enough", () => {
    rememberScrollPosition("k-plaza", 600);
    setActiveScrollKey("k-plaza");
    resumeScrollRecording({ preserveSaved: true });
    expect(peekSavedScrollPosition("k-plaza")).toBe(600);
    resumeScrollRecording();
    expect(peekSavedScrollPosition("k-plaza")).toBe(600);
  });

  it("pauses recording on every popstate, including shared default keys", () => {
    setActiveScrollKey("default");
    expect(shouldPauseRecordingOnPop("default")).toBe(true);
    expect(shouldPauseRecordingOnPop("k-next")).toBe(true);
  });

  it("resumes recording when a raw hash popstate is not handled by Layout", () => {
    const listeners = new Map<string, () => void>();
    const frames: Array<() => void> = [];
    const host = globalThis as unknown as {
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
      requestAnimationFrame?: (fn: () => void) => number;
      cancelAnimationFrame?: (id: number) => void;
      scrollY?: number;
    };
    const original = {
      add: host.addEventListener,
      remove: host.removeEventListener,
      raf: host.requestAnimationFrame,
      cancel: host.cancelAnimationFrame,
      y: host.scrollY,
    };
    host.addEventListener = (type, listener) => {
      listeners.set(type, listener);
    };
    host.removeEventListener = (type) => {
      listeners.delete(type);
    };
    host.requestAnimationFrame = (fn) => {
      frames.push(fn);
      return frames.length;
    };
    host.cancelAnimationFrame = () => undefined;
    host.scrollY = 57;
    const stop = installScrollRecorder();
    setActiveScrollKey("default");
    listeners.get("popstate")?.();
    expect(isRecordingScroll()).toBe(false);
    frames.shift()?.();
    frames.shift()?.();
    expect(isRecordingScroll()).toBe(true);
    expect(peekSavedScrollPosition("default")).toBe(57);

    listeners.get("popstate")?.();
    markRouteScrollHandled();
    frames.shift()?.();
    frames.shift()?.();
    expect(isRecordingScroll()).toBe(false);

    stop();
    host.addEventListener = original.add;
    host.removeEventListener = original.remove;
    host.requestAnimationFrame = original.raf;
    host.cancelAnimationFrame = original.cancel;
    host.scrollY = original.y;
  });

  it("preserves scroll on a same-path hash change", () => {
    expect(
      routeChangeScrollAction({
        navigationType: "PUSH",
        pathname: "/gallery",
        locationKey: "k-hash",
        previousPathname: "/gallery",
        previousLocationKey: "k-gallery",
        hash: "#main",
        previousHash: "",
      }),
    ).toEqual({ type: "preserve" });
  });

  it("treats a first raw hash move as preserve so the settled offset can be recorded", () => {
    rememberScrollPosition("default", 240);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "default",
        previousPathname: "/gallery",
        previousLocationKey: "default",
        hash: "#main",
        previousHash: "",
        rawHistoryEntry: true,
      }),
    ).toEqual({ type: "preserve" });
    expect(peekSavedScrollPosition("default")).toBe(240);
  });

  it("does not restore the default key when a raw skip-link hash entry is popped in", () => {
    rememberScrollPosition("default", 0);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "default",
        previousPathname: "/gallery",
        previousLocationKey: "k-gallery",
        hash: "#main",
        previousHash: "",
        rawHistoryEntry: true,
      }),
    ).toEqual({ type: "preserve" });
  });

  it("restores Back and Forward from continuously saved location keys", () => {
    rememberScrollPosition("k-plaza", 600);
    rememberScrollPosition("k-museum", 240);

    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "k-museum",
      }),
    ).toEqual({ type: "pop-restore", y: 240, h: 0 });

    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/",
        locationKey: "k-plaza",
      }),
    ).toEqual({ type: "pop-restore", y: 600, h: 0 });
  });

  it("saves document height with the scroll offset for POP restore", () => {
    rememberScrollPosition("k-museum", 240, 1200);
    expect(peekSavedScrollHeight("k-museum")).toBe(1200);
    expect(
      routeChangeScrollAction({
        navigationType: "POP",
        pathname: "/gallery",
        locationKey: "k-museum",
      }),
    ).toEqual({ type: "pop-restore", y: 240, h: 1200 });
  });
});
