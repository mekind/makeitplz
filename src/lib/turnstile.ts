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

export async function getTurnstileToken(siteKey: string | null): Promise<string | null> {
  if (!siteKey) return null;
  await loadScript();
  const turnstile = window.turnstile;
  if (!turnstile) throw new Error("turnstile");
  return new Promise((resolve, reject) => {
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
}
