interface TurnstileApi {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<void> | null = null;
let reserved: Promise<string> | null = null;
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

function issueToken(siteKey: string): Promise<string> {
  return loadScript().then(() => {
    const turnstile = window.turnstile;
    if (!turnstile) throw new Error("turnstile");
    return new Promise<string>((resolve, reject) => {
      const host = document.createElement("div");
      host.className = "turnstile-host";
      document.body.appendChild(host);
      let settled = false;
      const finish = (callback: () => void) => {
        if (settled) return;
        settled = true;
        callback();
        host.remove();
      };
      const widgetId = turnstile.render(host, {
        sitekey: siteKey,
        appearance: "interaction-only",
        callback: (token: string) => finish(() => resolve(token)),
        "error-callback": () => finish(() => reject(new Error("turnstile"))),
        "timeout-callback": () => finish(() => reject(new Error("turnstile"))),
      });
      host.dataset.widget = widgetId;
    });
  });
}

function reserveToken(siteKey: string): Promise<string> {
  if (reserved && reservedKey === siteKey) return reserved;
  reservedKey = siteKey;
  reserved = issueToken(siteKey).catch((reason: unknown) => {
    reserved = null;
    reservedKey = null;
    throw reason;
  });
  return reserved;
}

/** Issue the next token before the visitor votes or submits. */
export function prefetchTurnstileToken(siteKey: string | null): void {
  if (!siteKey) return;
  void reserveToken(siteKey).catch(() => {
    /* the next click will try again */
  });
}

export async function getTurnstileToken(siteKey: string | null): Promise<string | null> {
  if (!siteKey) return null;
  const pending = reserveToken(siteKey);
  reserved = null;
  reservedKey = null;
  const token = await pending;
  prefetchTurnstileToken(siteKey);
  return token;
}
