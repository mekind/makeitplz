const KEY_PREFIX = "makeitplz.proposalOwner.";

export function ownerTokenKey(proposalId: string): string {
  return `${KEY_PREFIX}${proposalId}`;
}

export function readOwnerToken(proposalId: string): string | null {
  try {
    return localStorage.getItem(ownerTokenKey(proposalId));
  } catch {
    return null;
  }
}

export function writeOwnerToken(proposalId: string, token: string): void {
  try {
    localStorage.setItem(ownerTokenKey(proposalId), token);
  } catch {
    /* private mode / quota — owner self-view just won't persist */
  }
}
