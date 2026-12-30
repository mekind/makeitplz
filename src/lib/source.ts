import { DEFAULT_SOURCE_URL } from "@shared/copy";

/** VITE_SOURCE_URL 이 있으면 기본 GitHub 저장소로 연결합니다. */
export function sourceUrl(): string {
  const fromEnv = import.meta.env.VITE_SOURCE_URL?.trim();
  return fromEnv || DEFAULT_SOURCE_URL;
}
