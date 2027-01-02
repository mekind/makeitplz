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

function issueToken(siteKey: string, hostParent?: HTMLElement | null): Promise<IssuedToken> {
  return loadScript().then(() => {
    const turnstile = window.turnstile;
    if (!turnstile) throw new Error("turnstile");
    return new Promise<IssuedToken>((resolve, reject) => {
      const host = document.createElement("div");
      host.className = "turnstile-host";
      (hostParent ?? document.body).appendChild(host);
      let settled = false;
      let widgetId = "";
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        callback();
        removeWidget(turnstile, widgetId);
        host.remove();
      };
      widgetId = turnstile.render(host, {
        sitekey: siteKey,
        appearance: "interaction-only",
        callback: (token: string) =>
          finish(() => resolve({ token, issuedAt: Date.now() })),
        "error-callback": () => finish(() => reject(new Error("turnstile"))),
        "timeout-callback": () => finish(() => reject(new Error("turnstile"))),
      });
      host.dataset.widget = widgetId;
      if (settled) removeWidget(turnstile, widgetId);
    });
  });
}

function reserveToken(siteKey: string, hostParent?: HTMLElement | null): Promise<IssuedToken> {
  if (reserved && reservedKey === siteKey) return reserved;
  reservedKey = siteKey;
  reserved = issueToken(siteKey, hostParent).catch((reason: unknown) => {
    reserved = null;
    reservedKey = null;
    throw reason;
  });
  return reserved;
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
  let issued = await pending;
  if (Date.now() - issued.issuedAt > TOKEN_MAX_AGE_MS) {
    issued = await issueToken(siteKey, hostParent);
  }
  prefetchTurnstileToken(siteKey, hostParent);
  return issued.token;
}
