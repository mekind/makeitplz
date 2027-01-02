import { visitChannelToCount } from "@shared/referral";

const VISIT_SESSION_KEY = "makeitplz.visit";

/**
 * Count this tab once. Known `?ref=` keeps its channel; anything else is `direct`.
 * Failures are swallowed so the page never waits on counting.
 */
export function trackReferralVisit(): void {
  try {
    const channel = visitChannelToCount(
      window.location.pathname,
      window.location.search,
      sessionStorage.getItem(VISIT_SESSION_KEY) === "1",
    );
    if (!channel) return;
    sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    void fetch("/api/ref", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ref: channel }),
      keepalive: true,
    }).catch(() => {
      // ignore network / storage errors
    });
  } catch {
    // ignore — counting must never break the page
  }
}

/** Vote request never reached the server. One beacon; HTTP responses are already logged. */
export function reportVoteNetworkFailure(): void {
  try {
    const body = JSON.stringify({ kind: "vote_network" });
    const blob = new Blob([body], { type: "application/json" });
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/events", blob)) return;
    void fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {
      // ignore
    });
  } catch {
    // ignore
  }
}
