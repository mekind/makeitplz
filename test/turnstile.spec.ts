import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type TurnstileOptions = {
  callback?: (token: string) => void;
};

const issued: string[] = [];
const removed: string[] = [];

function installTurnstile(): void {
  issued.length = 0;
  removed.length = 0;
  Object.assign(globalThis, {
    window: {
      turnstile: {
        render(_element: unknown, options: TurnstileOptions) {
          const id = `widget-${issued.length + 1}`;
          const token = `token-${issued.length + 1}`;
          issued.push(token);
          options.callback?.(token);
          return id;
        },
        remove(id: string) {
          removed.push(id);
        },
      },
    },
    document: {
      createElement() {
        return {
          className: "",
          dataset: {} as { widget?: string },
          remove() {},
        };
      },
      head: { appendChild() {} },
      body: { appendChild() {} },
    },
  });
}

async function loadTurnstile(): Promise<{
  prefetchTurnstileToken: (siteKey: string | null) => void;
  getTurnstileToken: (siteKey: string | null) => Promise<string | null>;
}> {
  vi.resetModules();
  // Keep this specifier dynamic so worker typecheck does not pull DOM client code.
  const specifier = "../src/lib/turnstile";
  return import(specifier);
}

describe("turnstile token reservation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-01-02T00:00:00.000Z"), toFake: ["Date"] });
    installTurnstile();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("discards a prefetched token older than 240 seconds and issues a new one", async () => {
    const { prefetchTurnstileToken, getTurnstileToken } = await loadTurnstile();
    prefetchTurnstileToken("site-key");
    await Promise.resolve();
    expect(issued).toEqual(["token-1"]);

    vi.setSystemTime(new Date("2027-01-02T00:04:01.000Z"));
    const token = await getTurnstileToken("site-key");

    expect(token).toBe("token-2");
    expect(token).not.toBe("token-1");
  });

  it("does not return the same token twice", async () => {
    const { prefetchTurnstileToken, getTurnstileToken } = await loadTurnstile();
    prefetchTurnstileToken("site-key");
    await Promise.resolve();

    const first = await getTurnstileToken("site-key");
    const second = await getTurnstileToken("site-key");

    expect(first).toBe("token-1");
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it("returns a different token on each consecutive call", async () => {
    const { getTurnstileToken } = await loadTurnstile();
    const tokens = [
      await getTurnstileToken("site-key"),
      await getTurnstileToken("site-key"),
      await getTurnstileToken("site-key"),
    ];

    expect(tokens.every(Boolean)).toBe(true);
    expect(new Set(tokens).size).toBe(tokens.length);
  });

  it("releases a section widget on unmount so the next token renders on the body", async () => {
    const bodyHosts: unknown[] = [];
    const removedIds: string[] = [];
    let renders = 0;
    const sectionHost = {
      isConnected: true,
      appendChild(node: { parent?: unknown }) {
        node.parent = sectionHost;
      },
    };
    Object.assign(globalThis, {
      window: {
        turnstile: {
          render(_element: unknown, options: TurnstileOptions) {
            renders += 1;
            const id = `widget-${renders}`;
            if (renders > 1) options.callback?.(`token-${renders}`);
            return id;
          },
          remove(id: string) {
            removedIds.push(id);
          },
        },
      },
      document: {
        createElement() {
          return {
            className: "",
            dataset: {} as { widget?: string },
            parent: null as unknown,
            remove() {
              this.parent = null;
            },
          };
        },
        head: { appendChild() {} },
        body: {
          appendChild(node: unknown) {
            bodyHosts.push(node);
          },
        },
      },
    });

    const { prefetchTurnstileToken, getTurnstileToken, releaseTurnstileHost } = await loadTurnstileRelease();
    prefetchTurnstileToken("site-key", sectionHost as unknown as HTMLElement);
    await Promise.resolve();
    await Promise.resolve();
    expect(renders).toBe(1);

    sectionHost.isConnected = false;
    releaseTurnstileHost(sectionHost as unknown as HTMLElement);
    expect(removedIds).toEqual(["widget-1"]);

    const token = await getTurnstileToken("site-key");
    expect(token).toBe("token-2");
    expect(bodyHosts.length).toBeGreaterThan(0);
  });
});

async function loadTurnstileRelease(): Promise<{
  prefetchTurnstileToken: (siteKey: string | null, hostParent?: HTMLElement | null) => void;
  getTurnstileToken: (siteKey: string | null) => Promise<string | null>;
  releaseTurnstileHost: (hostParent: HTMLElement | null) => void;
}> {
  vi.resetModules();
  const specifier = "../src/lib/turnstile";
  return import(specifier);
}
