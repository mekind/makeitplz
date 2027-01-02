let featureStatusOff: string[] | null = null;

export function peekFeatureStatusCache(): string[] | null {
  return featureStatusOff;
}

export function writeFeatureStatusCache(off: string[]): void {
  featureStatusOff = [...off];
}

/** Test helper. */
export function resetPageCacheForTests(): void {
  featureStatusOff = null;
}
