import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const STORAGE_KEY = "makeitplz.lab";

interface Persisted {
  theme: "light" | "dark";
  pixelPet: boolean;
  sparkles: boolean;
}

export interface LabValue {
  theme: "light" | "dark";
  pixelPet: boolean;
  sparkles: boolean;
  safe: boolean;
  appliedTheme: "light" | "dark";
  setTheme: (theme: "light" | "dark") => void;
  setPixelPet: (on: boolean) => void;
  setSparkles: (on: boolean) => void;
}

const LabContext = createContext<LabValue | null>(null);

function readSafe(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get("safe") === "1") sessionStorage.setItem("makeitplz.safe", "1");
  return sessionStorage.getItem("makeitplz.safe") === "1";
}

function readPersisted(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      return { theme: dark ? "dark" : "light", pixelPet: false, sparkles: false };
    }
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return {
      theme: parsed.theme === "dark" ? "dark" : "light",
      pixelPet: Boolean(parsed.pixelPet),
      sparkles: Boolean(parsed.sparkles),
    };
  } catch {
    return { theme: "light", pixelPet: false, sparkles: false };
  }
}

export function LabProvider({ children }: { children: ReactNode }) {
  const [safe] = useState(readSafe);
  const [state, setState] = useState<Persisted>(readPersisted);
  const appliedTheme = safe ? "light" : state.theme;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", appliedTheme);
    document.documentElement.style.colorScheme = appliedTheme;
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = appliedTheme === "dark" ? "#14121C" : "#FFF8EE";
    const favicon = document.querySelector<HTMLLinkElement>("link[data-favicon]");
    if (favicon) favicon.href = appliedTheme === "dark" ? "/favicon-dark-32.png" : "/favicon-32.png";
    if (!safe) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [appliedTheme, safe, state]);

  const value = useMemo<LabValue>(
    () => ({
      theme: state.theme,
      pixelPet: state.pixelPet,
      sparkles: state.sparkles,
      safe,
      appliedTheme,
      setTheme: (theme) => setState((current) => ({ ...current, theme })),
      setPixelPet: (pixelPet) => setState((current) => ({ ...current, pixelPet })),
      setSparkles: (sparkles) => setState((current) => ({ ...current, sparkles })),
    }),
    [appliedTheme, safe, state],
  );

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}

export function useLab(): LabValue {
  const value = useContext(LabContext);
  if (!value) throw new Error("LabProvider가 필요해요.");
  return value;
}
