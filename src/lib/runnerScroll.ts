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
  | { type: "pop-restore"; y: number; h: number };

let pending: PendingRunnerScroll | null = null;

/** True only for the document's first navigate/reload; consumed on first deep-link gallery scroll. */
let documentLandingScrollAvailable = detectDocumentLanding();

type SavedScroll = { y: number; h: number };

/** Saved window.scrollY and document height keyed by `${documentId}:${location.key}`. */
const scrollByLocationKey = new Map<string, SavedScroll>();
let lastPathname = "";
let lastHash = "";
const SCROLL_STORE_KEY = "makeitplz.scrollY";
let scrollStoreLoaded = false;
let documentScrollId = "";
let activeScrollKey: string | null = null;
let recordingScroll = true;
let scrollRaf = 0;
let recorderInstalled = false;
/** False until the first in-app location.key change; survives StrictMode remounts. */
let clientNavigationStarted = false;
/** popstate pauses recording; Layout marks the pause handled when it processes the route. */
let pauseGeneration = 0;
let handledPauseGeneration = 0;
let unhandledPauseRaf = 0;

type SessionStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function sessionStore(): SessionStore | undefined {
  return (globalThis as { sessionStorage?: SessionStore }).sessionStorage;
}

function storageKey(locationKey: string): string {
  return `${documentScrollId || "doc"}:${locationKey}`;
}

function ensureDocumentScrollId(): void {
  if (documentScrollId) return;
  documentScrollId = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function loadScrollStore(): void {
  if (scrollStoreLoaded) return;
  scrollStoreLoaded = true;
  ensureDocumentScrollId();
  try {
    const raw = sessionStore()?.getItem(SCROLL_STORE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        scrollByLocationKey.set(key, { y: Math.max(0, value), h: 0 });
        continue;
      }
      if (!value || typeof value !== "object") continue;
      const entry = value as { y?: unknown; h?: unknown };
      if (typeof entry.y === "number" && Number.isFinite(entry.y)) {
        const h = typeof entry.h === "number" && Number.isFinite(entry.h) ? Math.max(0, entry.h) : 0;
        scrollByLocationKey.set(key, { y: Math.max(0, entry.y), h });
      }
    }
  } catch {
    // Ignore corrupt session data and keep an empty in-memory map.
  }
}

function persistScrollStore(): void {
  try {
    sessionStore()?.setItem(SCROLL_STORE_KEY, JSON.stringify(Object.fromEntries(scrollByLocationKey)));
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

function currentScrollY(): number {
  const host = globalThis as unknown as { scrollY?: number };
  return typeof host.scrollY === "number" ? host.scrollY : 0;
}

function currentScrollHeight(): number {
  const host = globalThis as unknown as {
    document?: {
      scrollingElement?: { scrollHeight?: number } | null;
      documentElement?: { scrollHeight?: number };
    };
  };
  return host.document?.scrollingElement?.scrollHeight ?? host.document?.documentElement?.scrollHeight ?? 0;
}

function mainContainer(): { style: { minHeight: string } } | null {
  const host = globalThis as unknown as {
    document?: { getElementById?: (id: string) => { style?: { minHeight: string } } | null };
  };
  const node = host.document?.getElementById?.("main");
  return node?.style ? (node as { style: { minHeight: string } }) : null;
}

/** Keep the Back destination tall enough for the saved offset before content returns. */
export function holdDocumentHeight(height: number): void {
  const main = mainContainer();
  if (!main || height <= 0) return;
  main.style.minHeight = `${Math.ceil(height)}px`;
}

export function releaseDocumentHeight(): void {
  const main = mainContainer();
  if (main) main.style.minHeight = "";
}

function naturalHeightAllows(y: number): boolean {
  const main = mainContainer();
  const previous = main?.style.minHeight ?? "";
  if (main) main.style.minHeight = "";
  const viewport = (globalThis as { innerHeight?: number }).innerHeight ?? 0;
  const allows = currentScrollHeight() - viewport >= y - 1;
  if (!allows && main) {
    // Clearing the hold can clamp scrollY; put the reserved height back
    // before the next paint so the first frame stays at the saved offset.
    main.style.minHeight = previous;
    const host = globalThis as { scrollTo?: (x: number, y: number) => void; scrollY?: number };
    if (typeof host.scrollY === "number" && Math.abs(host.scrollY - y) > 1) {
      host.scrollTo?.(0, y);
    }
  }
  return allows;
}

export function noteHistoryLocation(pathname: string, hash: string): void {
  lastPathname = pathname;
  lastHash = hash;
}

function restorePopScrollEarly(): void {
  const host = globalThis as unknown as {
    location?: { pathname?: string; hash?: string };
    history?: { state?: { key?: unknown } | null };
    scrollTo?: (x: number, y: number) => void;
  };
  const pathname = host.location?.pathname ?? "";
  const hash = host.location?.hash ?? "";
  // Hash-only moves keep the anchor scroll; Layout records the settled offset.
  if (lastPathname && pathname === lastPathname && hash !== lastHash) return;
  if (!clientNavigationStarted && !lastPathname) return;
  const key = typeof host.history?.state?.key === "string" ? host.history.state.key : "default";
  const saved = peekSavedScroll(key);
  if (!saved) return;
  holdDocumentHeight(saved.h);
  host.scrollTo?.(0, saved.y);
}

/** Call once at app start so the browser does not fight SPA Back restoration. */
export function enableManualScrollRestoration(): void {
  const hist = (globalThis as { history?: { scrollRestoration?: string } }).history;
  if (hist && "scrollRestoration" in hist) {
    hist.scrollRestoration = "manual";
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

function peekSavedScroll(locationKey: string): SavedScroll | undefined {
  loadScrollStore();
  return scrollByLocationKey.get(storageKey(locationKey));
}

export function rememberScrollPosition(locationKey: string, y: number, height?: number): void {
  loadScrollStore();
  const previous = scrollByLocationKey.get(storageKey(locationKey));
  const h = Math.max(0, height ?? (currentScrollHeight() || previous?.h || 0));
  scrollByLocationKey.set(storageKey(locationKey), { y: Math.max(0, y), h });
  persistScrollStore();
}

export function peekSavedScrollPosition(locationKey: string): number | undefined {
  return peekSavedScroll(locationKey)?.y;
}

export function peekSavedScrollHeight(locationKey: string): number {
  return peekSavedScroll(locationKey)?.h ?? 0;
}

/** Copy a previously recorded offset onto a new location.key without reading scrollY. */
export function carryScrollPosition(fromKey: string, toKey: string): void {
  const saved = peekSavedScroll(fromKey);
  if (!saved) return;
  rememberScrollPosition(toKey, saved.y, saved.h);
}

export function setActiveScrollKey(locationKey: string): void {
  activeScrollKey = locationKey;
}

export function pauseScrollRecording(): void {
  recordingScroll = false;
}

/** Layout handled the current popstate pause, so the fallback must not resume early. */
export function markRouteScrollHandled(): void {
  handledPauseGeneration = pauseGeneration;
}

export function resumeScrollRecording(_opts?: { preserveSaved?: boolean }): void {
  // Do not read scrollY here: a route or hash change may already have moved it.
  // The leaving offset was recorded by the scroll listener before navigation.
  recordingScroll = true;
}

export function isRecordingScroll(): boolean {
  return recordingScroll;
}

export function markClientNavigation(): void {
  clientNavigationStarted = true;
}

export function hasClientNavigationStarted(): boolean {
  return clientNavigationStarted;
}

/** Pause on every popstate so a transition scroll cannot overwrite the leaving entry. */
export function shouldPauseRecordingOnPop(_nextKey?: string | null): boolean {
  return true;
}

function recordActiveScroll(): void {
  if (!recordingScroll || !activeScrollKey) return;
  rememberScrollPosition(activeScrollKey, currentScrollY());
}

/**
 * Record the settled offset for this location after a hash move.
 * No-ops if a later navigation already paused recording or left this entry.
 */
export function recordSettledScroll(locationKey: string): void {
  if (!recordingScroll || activeScrollKey !== locationKey) return;
  rememberScrollPosition(locationKey, currentScrollY());
}

function resumeUnhandledHashPause(): void {
  // React Router can miss a raw hash popstate when location.key stays "default".
  // Layout then never resumes recording, so later scrolls are not saved.
  if (recordingScroll || handledPauseGeneration >= pauseGeneration) return;
  recordingScroll = true;
  if (activeScrollKey) recordSettledScroll(activeScrollKey);
}

/** Passive, rAF-throttled recorder keyed by the current location.key. */
export function installScrollRecorder(): () => void {
  const host = globalThis as unknown as {
    addEventListener?: (
      type: string,
      listener: () => void,
      opts?: { passive?: boolean },
    ) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
    requestAnimationFrame?: (fn: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  if (typeof host.addEventListener !== "function") return () => undefined;

  const onScroll = () => {
    if (!recordingScroll || !activeScrollKey) return;
    loadScrollStore();
    // Keep the in-memory value current immediately so a fast Back cannot
    // beat the rAF, but never read scrollY later at navigation time.
    scrollByLocationKey.set(storageKey(activeScrollKey), {
      y: Math.max(0, currentScrollY()),
      h: Math.max(0, currentScrollHeight()),
    });
    if (scrollRaf) return;
    const schedule = host.requestAnimationFrame ?? ((fn: () => void) => {
      fn();
      return 0;
    });
    scrollRaf = schedule(() => {
      scrollRaf = 0;
      recordActiveScroll();
    });
  };

  const onHistoryChange = () => {
    // Pause before React paints so Back/hash transitions cannot overwrite
    // the leaving entry. Layout resumes recording after it handles the route.
    pauseScrollRecording();
    restorePopScrollEarly();
    pauseGeneration += 1;
    const schedule = host.requestAnimationFrame ?? ((fn: () => void) => {
      fn();
      return 0;
    });
    if (unhandledPauseRaf) host.cancelAnimationFrame?.(unhandledPauseRaf);
    unhandledPauseRaf = schedule(() => {
      unhandledPauseRaf = schedule(() => {
        unhandledPauseRaf = 0;
        resumeUnhandledHashPause();
      });
    });
  };

  host.addEventListener("scroll", onScroll, { passive: true });
  host.addEventListener("popstate", onHistoryChange);
  recorderInstalled = true;
  const loc = (globalThis as { location?: { pathname?: string; hash?: string } }).location;
  lastPathname = loc?.pathname ?? "";
  lastHash = loc?.hash ?? "";
  return () => {
    host.removeEventListener?.("scroll", onScroll);
    host.removeEventListener?.("popstate", onHistoryChange);
    if (unhandledPauseRaf) host.cancelAnimationFrame?.(unhandledPauseRaf);
    unhandledPauseRaf = 0;
    recorderInstalled = false;
  };
}

type TimerHandle = number;

type DomHost = {
  document?: {
    scrollingElement?: { scrollHeight?: number } | null;
    documentElement?: { scrollHeight?: number };
  };
  innerHeight?: number;
  scrollY?: number;
  scrollTo?: (x: number, y: number) => void;
  requestAnimationFrame?: (fn: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  addEventListener?: (type: string, listener: () => void, opts?: { passive?: boolean }) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
};

/**
 * On POP, keep calling scrollTo(0, y) until the page is tall enough and the
 * offset sticks, or ~2000ms elapse. User input cancels the restore.
 */
export function restoreScrollWhenReady(
  y: number,
  opts?: {
    timeoutMs?: number;
    now?: () => number;
    getScrollHeight?: () => number;
    getViewportHeight?: () => number;
    getScrollY?: () => number;
    scrollTo?: (top: number) => void;
    schedule?: (fn: () => void) => TimerHandle;
    cancel?: (id: TimerHandle) => void;
    onDone?: (restored: boolean) => void;
  },
): () => void {
  const host = globalThis as unknown as DomHost;
  const timeoutMs = opts?.timeoutMs ?? 2000;
  const now = opts?.now ?? (() => Date.now());
  const started = now();
  const getScrollHeight =
    opts?.getScrollHeight ??
    (() =>
      host.document?.scrollingElement?.scrollHeight ??
      host.document?.documentElement?.scrollHeight ??
      0);
  const getViewportHeight = opts?.getViewportHeight ?? (() => host.innerHeight ?? 0);
  const getScrollY = opts?.getScrollY ?? (() => host.scrollY ?? 0);
  const scrollTo =
    opts?.scrollTo ??
    ((top: number) => {
      host.scrollTo?.(0, top);
    });
  const schedule =
    opts?.schedule ??
    ((fn: () => void) => {
      if (typeof host.requestAnimationFrame === "function") return host.requestAnimationFrame(fn);
      return 0;
    });
  const cancelFrame =
    opts?.cancel ??
    ((id: TimerHandle) => {
      host.cancelAnimationFrame?.(id);
    });

  let cancelled = false;
  let handle: TimerHandle | undefined;

  const stopForUser = () => {
    cancelled = true;
    if (handle !== undefined) cancelFrame(handle);
    releaseDocumentHeight();
    opts?.onDone?.(true);
  };

  const userEvents = ["wheel", "touchstart", "keydown"] as const;
  for (const type of userEvents) {
    host.addEventListener?.(type, stopForUser, { passive: true });
  }

  const finish = (restored: boolean) => {
    for (const type of userEvents) host.removeEventListener?.(type, stopForUser);
    releaseDocumentHeight();
    opts?.onDone?.(restored);
  };

  const tick = () => {
    if (cancelled) return;
    const max = Math.max(0, getScrollHeight() - getViewportHeight());
    const tallEnough = max >= y - 1;
    if (tallEnough) {
      // Keep re-applying for the retry window so a late layout/browser jump
      // cannot leave the restored offset behind.
      if (Math.abs(getScrollY() - y) > 1) scrollTo(y);
      if (naturalHeightAllows(y)) releaseDocumentHeight();
    }
    if (now() - started >= timeoutMs) {
      releaseDocumentHeight();
      if (tallEnough || naturalHeightAllows(y)) scrollTo(y);
      finish(Math.abs(getScrollY() - y) <= 1);
      return;
    }
    handle = schedule(tick);
  };

  handle = schedule(tick);
  return () => {
    cancelled = true;
    if (handle !== undefined) cancelFrame(handle);
    for (const type of userEvents) host.removeEventListener?.(type, stopForUser);
    releaseDocumentHeight();
  };
}

/** Test helper — reset module state between cases. */
export function resetRunnerScrollForTests(opts?: { documentLanding?: boolean }): void {
  pending = null;
  documentLandingScrollAvailable = opts?.documentLanding ?? false;
  scrollByLocationKey.clear();
  scrollStoreLoaded = true;
  documentScrollId = "test-doc";
  activeScrollKey = null;
  recordingScroll = true;
  scrollRaf = 0;
  clientNavigationStarted = false;
  lastPathname = "";
  lastHash = "";
  releaseDocumentHeight();
  pauseGeneration = 0;
  handledPauseGeneration = 0;
  unhandledPauseRaf = 0;
  try {
    sessionStore()?.removeItem(SCROLL_STORE_KEY);
  } catch {
    // Tests may not provide sessionStorage.
  }
}

/**
 * In-app route policy:
 * - POP: restore saved scroll for location.key when present; never reset-top / runner / guestbook.
 * - PUSH/REPLACE: guestbook binds; top-level section change → reset-top;
 *   same-section (e.g. /gallery/:a → /gallery/:b) keeps position.
 * Scroll offsets are recorded by the scroll listener, never read at navigation time.
 */
export function routeChangeScrollAction(input: {
  navigationType: "POP" | "PUSH" | "REPLACE";
  pathname: string;
  locationKey: string;
  previousPathname?: string | null;
  previousLocationKey?: string | null;
  hash?: string | null;
  previousHash?: string | null;
  /** True when the history entry was created outside React Router, e.g. href="#main". */
  rawHistoryEntry?: boolean;
}): RouteScrollAction {
  const hashOnly =
    input.previousPathname != null &&
    input.previousPathname === input.pathname &&
    (input.previousHash ?? "") !== (input.hash ?? "");
  // Raw hash entries reuse location.key "default". Restoring that key would
  // undo the anchor scroll and can clobber the previous page's saved offset.
  if (hashOnly && (input.navigationType !== "POP" || input.rawHistoryEntry || input.previousLocationKey === input.locationKey)) {
    return { type: "preserve" };
  }

  if (input.navigationType === "POP") {
    // Back/Forward must not honor a leftover guestbook request.
    clearRunnerScrollRequest();
    const saved = peekSavedScrollPosition(input.locationKey);
    // Manual restoration will not put the previous page back, so a missing
    // entry still needs an explicit restore to the top.
    return { type: "pop-restore", y: saved ?? 0, h: peekSavedScrollHeight(input.locationKey) };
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

export function isScrollRecorderInstalled(): boolean {
  return recorderInstalled;
}
