/** Footer / gallery: request scrolling `#runner` into view after the next layout. */

export const RUNNER_SCROLL_EVENT = "makeitplz:runner-scroll";
export const GUESTBOOK_PATH = "/gallery/w00-guestbook";

type PendingRunnerScroll = {
  /** Opaque id for this guestbook-link click. */
  id: string;
  /** Bound to `location.key` once that navigation lands; null while in flight. */
  locationKey: string | null;
};

let pending: PendingRunnerScroll | null = null;

/** True only for the document's first navigate/reload; consumed on first deep-link gallery scroll. */
let documentLandingScrollAvailable = detectDocumentLanding();

type EventHost = {
  dispatchEvent?: (event: { type: string }) => void;
  Event?: new (type: string) => { type: string };
};

function detectDocumentLanding(): boolean {
  const perf = globalThis as unknown as {
    performance?: { getEntriesByType?: (type: string) => { type?: string }[] };
  };
  const entry = perf.performance?.getEntriesByType?.("navigation")?.[0];
  return entry?.type === "navigate" || entry?.type === "reload";
}

function newPendingId(): string {
  return `runner-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function dispatchRunnerScrollEvent(): void {
  const host = globalThis as unknown as EventHost;
  if (typeof host.dispatchEvent === "function" && typeof host.Event === "function") {
    host.dispatchEvent(new host.Event(RUNNER_SCROLL_EVENT));
  }
}

/** Footer guestbook click: start a scroll request bound later to the resulting location.key. */
export function requestRunnerScroll(): string {
  const id = newPendingId();
  pending = { id, locationKey: null };
  dispatchRunnerScrollEvent();
  return id;
}

export function hasPendingRunnerScroll(): boolean {
  return pending !== null;
}

export function hasPendingRunnerScrollFor(locationKey: string): boolean {
  return pending?.locationKey === locationKey;
}

export function peekUnboundRunnerScroll(): boolean {
  return pending !== null && pending.locationKey === null;
}

/**
 * Bind an unbound guestbook scroll request to this location when the pathname matches.
 * Returns true when this location owns the pending guestbook scroll (newly bound or already).
 */
export function bindPendingRunnerScroll(pathname: string, locationKey: string): boolean {
  if (!pending) return false;
  if (pending.locationKey === locationKey) return true;
  if (pending.locationKey !== null) return false;
  if (pathname !== GUESTBOOK_PATH) return false;
  pending = { ...pending, locationKey };
  return true;
}

/** Drop a pending request without scrolling (interrupted in-app navigation). */
export function clearRunnerScrollRequest(): void {
  pending = null;
}

/**
 * Clear only a request already bound to this location.
 * Unbound requests must survive the outgoing Gallery cleanup so the destination can bind them.
 */
export function clearRunnerScrollRequestFor(locationKey: string): void {
  if (pending?.locationKey === locationKey) {
    pending = null;
  }
}

/** Consume a pending request only if it is still bound to this location. */
export function takePendingRunnerScroll(locationKey: string): boolean {
  if (pending?.locationKey !== locationKey) return false;
  pending = null;
  return true;
}

/** Peek: hard document load/reload may auto-scroll a deep-linked feature once. */
export function canDocumentFeatureLandingScroll(hasFeatureId: boolean): boolean {
  return hasFeatureId && documentLandingScrollAvailable;
}

/** Consume the document-load landing scroll after it is used or skipped. */
export function consumeDocumentFeatureLandingScroll(): void {
  documentLandingScrollAvailable = false;
}

/** Test helper — reset module state between cases. */
export function resetRunnerScrollForTests(opts?: { documentLanding?: boolean }): void {
  pending = null;
  documentLandingScrollAvailable = opts?.documentLanding ?? false;
}

/**
 * In-app route policy (PUSH/REPLACE): guestbook-link keeps pending; everything else
 * clears it and should scroll to top. POP keeps scroll (Back/Forward).
 */
export function routeChangeScrollAction(input: {
  navigationType: "POP" | "PUSH" | "REPLACE";
  pathname: string;
  locationKey: string;
}): "guestbook-bind" | "reset-top" | "pop-preserve" {
  if (input.navigationType === "POP") {
    if (!hasPendingRunnerScrollFor(input.locationKey)) {
      clearRunnerScrollRequest();
    }
    return "pop-preserve";
  }
  // Any in-app PUSH/REPLACE ends the document-load landing window.
  documentLandingScrollAvailable = false;
  if (bindPendingRunnerScroll(input.pathname, input.locationKey)) {
    return "guestbook-bind";
  }
  clearRunnerScrollRequest();
  return "reset-top";
}

/** Ctrl/Cmd/Shift/Alt or non-primary button — let the browser open a new tab. */
export function isModifiedNavigationClick(event: {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  button: number;
}): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
}
