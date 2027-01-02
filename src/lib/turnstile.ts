interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TOKEN_MAX_AGE_MS = 240_000;

type IssuedToken = { token: string; issuedAt: number };

let loading: Promise<void> | null = null;
let reserved: Promise<IssuedToken> | null = null;
let reservedKey: string | null = null;
let reservedHost: HTMLElement | null = null;

type ActiveWidget = {
  host: HTMLElement;
  parent: HTMLElement;
  widgetId: string;
  reject: (reason: Error) => void;
};

let activeWidget: ActiveWidget | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("turnstile"));
    document.head.appendChild(script);
  });
  return loading;
}

function removeWidget(turnstile: TurnstileApi, widgetId: string): void {
  if (!widgetId || typeof turnstile.remove !== "function") return;
  turnstile.remove(widgetId);
}

function clearReservation(pending: Promise<IssuedToken> | null): void {
  if (reserved !== pending) return;
  reserved = null;
  reservedKey = null;
  reservedHost = null;
}

function issueToken(siteKey: string, hostParent?: HTMLElement | null): Promise<IssuedToken> {
  return loadScript().then(() => {
    const turnstile = window.turnstile;
    if (!turnstile) throw new Error("turnstile");
    if (hostParent && hostParent.isConnected === false) throw new Error("turnstile");
    return new Promise<IssuedToken>((resolve, reject) => {
      const parent = hostParent ?? document.body;
      const host = document.createElement("div");
      host.className = "turnstile-host";
      parent.appendChild(host);
      let settled = false;
      let widgetId = "";
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        if (activeWidget?.host === host) activeWidget = null;
        callback();
        removeWidget(turnstile, widgetId);
        host.remove();
      };
      activeWidget = {
        host,
        parent,
        widgetId: "",
        reject: (reason) => finish(() => reject(reason)),
      };
      widgetId = turnstile.render(host, {
        sitekey: siteKey,
        appearance: "interaction-only",
        callback: (token: string) =>
          finish(() => resolve({ token, issuedAt: Date.now() })),
        "error-callback": () => finish(() => reject(new Error("turnstile"))),
        "timeout-callback": () => finish(() => reject(new Error("turnstile"))),
      });
      if (activeWidget?.host === host) activeWidget.widgetId = widgetId;
      host.dataset.widget = widgetId;
      if (settled) removeWidget(turnstile, widgetId);
    });
  });
}

function reserveToken(siteKey: string, hostParent?: HTMLElement | null): Promise<IssuedToken> {
  if (reserved && reservedKey === siteKey) return reserved;
  reservedKey = siteKey;
  reservedHost = hostParent ?? null;
  const pending = issueToken(siteKey, hostParent).catch((reason: unknown) => {
    clearReservation(pending);
    throw reason;
  });
  reserved = pending;
  return pending;
}

/** Drop a widget rendered into a host that is leaving the page. */
export function releaseTurnstileHost(hostParent: HTMLElement | null): void {
  if (!hostParent) return;
  const ownsActive = activeWidget?.parent === hostParent;
  const ownsReserved = reservedHost === hostParent;
  if (!ownsActive && !ownsReserved) return;
  if (ownsActive && activeWidget) {
    activeWidget.reject(new Error("turnstile"));
  }
  reserved = null;
  reservedKey = null;
  reservedHost = null;
}

/** Issue the next token before the visitor votes or submits. */
export function prefetchTurnstileToken(siteKey: string | null, hostParent?: HTMLElement | null): void {
  if (!siteKey) return;
  void reserveToken(siteKey, hostParent).catch(() => {
    /* the next click will try again */
  });
}

export async function getTurnstileToken(
  siteKey: string | null,
  hostParent?: HTMLElement | null,
): Promise<string | null> {
  if (!siteKey) return null;
  const pending = reserveToken(siteKey, hostParent);
  reserved = null;
  reservedKey = null;
  reservedHost = null;
  let issued = await pending;
  if (Date.now() - issued.issuedAt > TOKEN_MAX_AGE_MS) {
    issued = await issueToken(siteKey, hostParent);
  }
  prefetchTurnstileToken(siteKey, hostParent);
  return issued.token;
}
