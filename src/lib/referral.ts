import { parseReferralChannel, type ReferralChannelId } from "@shared/referral";

const SESSION_PREFIX = "makeitplz.ref.";

function sessionKey(channel: ReferralChannelId): string {
  return `${SESSION_PREFIX}${channel}`;
}

/**
 * If the URL has a known `?ref=` tag, ping `/api/ref` once per browser session.
 * Failures are swallowed so the page never waits on counting.
 */
export function trackReferralVisit(): void {
  try {
    const channel = parseReferralChannel(new URLSearchParams(window.location.search).get("ref"));
    if (!channel) return;
    if (sessionStorage.getItem(sessionKey(channel)) === "1") return;
    sessionStorage.setItem(sessionKey(channel), "1");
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
