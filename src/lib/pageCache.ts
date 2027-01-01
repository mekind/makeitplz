import type { HomeResponse } from "@shared/types";

let featureStatusOff: string[] | null = null;
let homeCache: HomeResponse | null = null;
let voteCache: string[] | null = null;

export function peekFeatureStatusCache(): string[] | null {
  return featureStatusOff;
}

export function writeFeatureStatusCache(off: string[]): void {
  featureStatusOff = [...off];
}

export function peekHomeCache(): HomeResponse | null {
  return homeCache;
}

export function writeHomeCache(home: HomeResponse): void {
  homeCache = home;
}

export function peekVoteCache(): string[] | null {
  return voteCache;
}

export function writeVoteCache(votes: string[]): void {
  voteCache = [...votes];
}

/** Test helper. */
export function resetPageCacheForTests(): void {
  featureStatusOff = null;
  homeCache = null;
  voteCache = null;
}
