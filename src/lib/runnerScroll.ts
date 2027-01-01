/** Footer / gallery: request scrolling `#runner` into view after the next layout. */

export const RUNNER_SCROLL_EVENT = "makeitplz:runner-scroll";

let pending = false;

type EventHost = {
  dispatchEvent?: (event: { type: string }) => void;
  Event?: new (type: string) => { type: string };
};

export function requestRunnerScroll(): void {
  pending = true;
  const host = globalThis as unknown as EventHost;
  if (typeof host.dispatchEvent === "function" && typeof host.Event === "function") {
    host.dispatchEvent(new host.Event(RUNNER_SCROLL_EVENT));
  }
}

export function hasPendingRunnerScroll(): boolean {
  return pending;
}

/** Drop a pending request without scrolling (route change / unmount). */
export function clearRunnerScrollRequest(): void {
  pending = false;
}

/** Returns whether a scroll was requested and clears the pending flag. */
export function takePendingRunnerScroll(): boolean {
  const value = pending;
  pending = false;
  return value;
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
