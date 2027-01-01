/** Footer / gallery: request scrolling `#runner` into view after the next layout. */

export const RUNNER_SCROLL_EVENT = "makeitplz:runner-scroll";
export const GUESTBOOK_PATH = "/gallery/w00-guestbook";

type PendingRunnerScroll = {
  /** Opaque id for this guestbook-link click. */
  id: string;
  /** Bound to `location.key` once that navigation lands; null while in flight. */
  locationKey: string | null;
};

export type RouteScrollAction =
  | { type: "guestbook-bind" }
  | { type: "reset-top" }
  | { type: "preserve" }
  | { type: "pop-restore"; y: number }
  | { type: "pop-default" };

let pending: PendingRunnerScroll | null = null;

/** True only for the document's first navigate/reload; consumed on first deep-link gallery scroll. */
let documentLandingScrollAvailable = detectDocumentLanding();

/** Saved window.scrollY keyed by React Router location.key. */
const scrollByLocationKey = new Map<string, number>();
const SCROLL_STORE_KEY = "makeitplz.scrollY";
let scrollStoreLoaded = false;

function loadScrollStore(): void {
  if (scrollStoreLoaded) return;
  scrollStoreLoaded = true;
  try {
    const raw = (globalThis as { sessionStorage?: { getItem(key: string): string | null } }).sessionStorage?.getItem(
      SCROLL_STORE_KEY,
    );
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        scrollByLocationKey.set(key, Math.max(0, value));
      }
    }
  } catch {
    // Ignore corrupt session data and keep an empty in-memory map.
  }
}

function persistScrollStore(): void {
  try {
    (
      globalThis as { sessionStorage?: { setItem(key: string, value: string): void } }
    ).sessionStorage?.setItem(SCROLL_STORE_KEY, JSON.stringify(Object.fromEntries(scrollByLocationKey)));
  } catch {
    // Private mode / quota — in-memory map is enough for same-tab SPA nav.
  }
}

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

/** Plaza / museum / hall / admin / … — feature switches inside /gallery share one section. */
export function topLevelSection(pathname: string): string {
  if (pathname === "/" || pathname === "") return "plaza";
  if (pathname.startsWith("/gallery")) return "gallery";
  if (pathname.startsWith("/hall")) return "hall";
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/p/")) return "proposal";
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment || "other";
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

export function rememberScrollPosition(locationKey: string, y: number): void {
  loadScrollStore();
  scrollByLocationKey.set(locationKey, Math.max(0, y));
  persistScrollStore();
}

export function peekSavedScrollPosition(locationKey: string): number | undefined {
  loadScrollStore();
  return scrollByLocationKey.get(locationKey);
}

/**
 * Restore a saved scrollY once the document is tall enough.
 * Retries briefly so async page content can finish laying out.
 */
type TimerHandle = number | { __brand?: "timeout" };

type DomHost = {
  document?: { documentElement?: { scrollHeight?: number } };
  innerHeight?: number;
  scrollTo?: (options: { top: number; left: number; behavior: "auto" }) => void;
  requestAnimationFrame?: (fn: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  setTimeout?: (fn: () => void, ms: number) => TimerHandle;
  clearTimeout?: (id: TimerHandle) => void;
};

export function restoreScrollWhenReady(
  y: number,
  opts?: {
    maxTries?: number;
    getScrollHeight?: () => number;
    getViewportHeight?: () => number;
    scrollTo?: (top: number) => void;
    schedule?: (fn: () => void) => TimerHandle;
    cancel?: (id: TimerHandle) => void;
  },
): () => void {
  const host = globalThis as unknown as DomHost;
  const maxTries = opts?.maxTries ?? 120;
  const getScrollHeight =
    opts?.getScrollHeight ?? (() => host.document?.documentElement?.scrollHeight ?? 0);
  const getViewportHeight = opts?.getViewportHeight ?? (() => host.innerHeight ?? 0);
  const scrollTo =
    opts?.scrollTo ??
    ((top: number) => {
      host.scrollTo?.({ top, left: 0, behavior: "auto" });
    });
  const schedule =
    opts?.schedule ??
    ((fn: () => void) => {
      if (typeof host.requestAnimationFrame === "function") return host.requestAnimationFrame(fn);
      return host.setTimeout?.(fn, 16) ?? 0;
    });
  const cancel =
    opts?.cancel ??
    ((id: TimerHandle) => {
      if (typeof id === "number" && typeof host.cancelAnimationFrame === "function") {
        host.cancelAnimationFrame(id);
        return;
      }
      host.clearTimeout?.(id);
    });

  let cancelled = false;
  let tries = 0;
  let handle: TimerHandle | undefined;

  const tick = () => {
    if (cancelled) return;
    const max = Math.max(0, getScrollHeight() - getViewportHeight());
    if (max >= y || tries >= maxTries) {
      scrollTo(Math.min(y, max));
      return;
    }
    tries += 1;
    handle = schedule(tick);
  };

  handle = schedule(tick);
  return () => {
    cancelled = true;
    if (handle !== undefined) cancel(handle);
  };
}

/** Test helper — reset module state between cases. */
export function resetRunnerScrollForTests(opts?: { documentLanding?: boolean }): void {
  pending = null;
  documentLandingScrollAvailable = opts?.documentLanding ?? false;
  scrollByLocationKey.clear();
  scrollStoreLoaded = true;
  try {
    (globalThis as { sessionStorage?: { removeItem(key: string): void } }).sessionStorage?.removeItem(
      SCROLL_STORE_KEY,
    );
  } catch {
    // Tests may not provide sessionStorage.
  }
}

/**
 * In-app route policy:
 * - POP: restore saved scroll for location.key when present; never reset-top / runner / guestbook.
 * - PUSH/REPLACE: remember previous scroll; guestbook binds; top-level section change → reset-top;
 *   same-section (e.g. /gallery/:a → /gallery/:b) keeps position.
 */
export function routeChangeScrollAction(input: {
  navigationType: "POP" | "PUSH" | "REPLACE";
  pathname: string;
  locationKey: string;
  previousPathname?: string | null;
  previousLocationKey?: string | null;
  scrollY?: number;
}): RouteScrollAction {
  // Always remember the page being left — Back and Forward are both POP.
  if (input.previousLocationKey != null && typeof input.scrollY === "number") {
    rememberScrollPosition(input.previousLocationKey, input.scrollY);
  }

  if (input.navigationType === "POP") {
    // Back/Forward must not honor a leftover guestbook request.
    clearRunnerScrollRequest();
    const saved = peekSavedScrollPosition(input.locationKey);
    if (saved === undefined) return { type: "pop-default" };
    return { type: "pop-restore", y: saved };
  }

  // Any in-app PUSH/REPLACE ends the document-load landing window.
  documentLandingScrollAvailable = false;

  if (bindPendingRunnerScroll(input.pathname, input.locationKey)) {
    return { type: "guestbook-bind" };
  }

  clearRunnerScrollRequest();

  const previous = input.previousPathname;
  if (previous != null && topLevelSection(previous) === topLevelSection(input.pathname)) {
    return { type: "preserve" };
  }
  return { type: "reset-top" };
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
