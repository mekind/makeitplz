/** Footer / gallery: request scrolling `#runner` into view after the next layout. */

export const RUNNER_SCROLL_EVENT = "makeitplz:runner-scroll";

let pending = false;

export function requestRunnerScroll(): void {
  pending = true;
  window.dispatchEvent(new Event(RUNNER_SCROLL_EVENT));
}

export function hasPendingRunnerScroll(): boolean {
  return pending;
}

/** Returns whether a scroll was requested and clears the pending flag. */
export function takePendingRunnerScroll(): boolean {
  const value = pending;
  pending = false;
  return value;
}
