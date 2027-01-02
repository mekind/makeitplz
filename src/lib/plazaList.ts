import { isFeaturedLaunchCandidate } from "../../shared/copy";
import type { ProposalView } from "../../shared/types";

export type PlazaSort = "votes" | "new";

function isSeedCandidate(id: string): boolean {
  return id.startsWith("seed-candidate-");
}

function comparePopular(a: ProposalView, b: ProposalView): number {
  if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
  // Tie: visitor proposals before operator seed examples.
  const aSeed = isSeedCandidate(a.id) ? 1 : 0;
  const bSeed = isSeedCandidate(b.id) ? 1 : 0;
  if (aSeed !== bSeed) return aSeed - bSeed;
  return a.createdAt.localeCompare(b.createdAt);
}

function compareNew(a: ProposalView, b: ProposalView): number {
  return b.createdAt.localeCompare(a.createdAt);
}

/**
 * Split plaza candidates: featured seeds stay in the primary board,
 * remaining operator examples fold under "더 보기".
 * 인기순 sorts primary by votes (ties: visitor before seed).
 * 최신순 sorts primary by createdAt only.
 */
export function splitPlazaCandidates(
  visible: ProposalView[],
  sort: PlazaSort = "votes",
): {
  primary: ProposalView[];
  moreSeeds: ProposalView[];
} {
  const seeds = visible.filter((item) => isSeedCandidate(item.id));
  const main = visible.filter((item) => !isSeedCandidate(item.id));
  const featured = seeds.filter((item) => isFeaturedLaunchCandidate(item.id));
  const rest = seeds.filter((item) => !isFeaturedLaunchCandidate(item.id));
  const combined = [...main, ...featured];
  const compare = sort === "new" ? compareNew : comparePopular;
  return {
    primary: [...combined].sort(compare),
    moreSeeds: [...rest].sort(compare),
  };
}

/** Ids that share the top vote count (> 0) among voting proposals. */
export function leadingVoteIds(voting: ProposalView[]): Set<string> {
  const open = voting.filter((item) => item.status === "voting" && item.voteCount > 0);
  if (open.length === 0) return new Set();
  const top = Math.max(...open.map((item) => item.voteCount));
  return new Set(open.filter((item) => item.voteCount === top).map((item) => item.id));
}

/** True when the round has candidates and every candidate still has 0 votes. */
export function isAllZeroRound(candidates: ProposalView[]): boolean {
  return candidates.length > 0 && candidates.every((item) => item.voteCount === 0);
}

/**
 * Keep every launch example on the board. Votes must not fold the rest
 * behind "더 보기". 인기순 ranks the combined list, so a voted example
 * is not stuck below featured seeds that still have fewer votes.
 */
export function plazaBoardLists(
  primary: ProposalView[],
  moreSeeds: ProposalView[],
  _allZero = false,
  sort: PlazaSort = "votes",
): { boardPrimary: ProposalView[]; boardMoreSeeds: ProposalView[] } {
  const compare = sort === "new" ? compareNew : comparePopular;
  return { boardPrimary: [...primary, ...moreSeeds].sort(compare), boardMoreSeeds: [] };
}
