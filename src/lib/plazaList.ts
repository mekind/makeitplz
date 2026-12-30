import { isFeaturedLaunchCandidate } from "../../shared/copy";
import type { ProposalView } from "../../shared/types";

/**
 * Split plaza candidates the way the original plaza did:
 * visitor proposals first, then featured operator seeds; remaining seeds fold under "더 보기".
 * Do not re-sort after concat — a new 0-vote visitor stays above featured seeds.
 */
export function splitPlazaCandidates(visible: ProposalView[]): {
  primary: ProposalView[];
  moreSeeds: ProposalView[];
} {
  const seeds = visible.filter((item) => item.id.startsWith("seed-candidate-"));
  const main = visible.filter((item) => !item.id.startsWith("seed-candidate-"));
  const featured = seeds.filter((item) => isFeaturedLaunchCandidate(item.id));
  const rest = seeds.filter((item) => !isFeaturedLaunchCandidate(item.id));
  return { primary: [...main, ...featured], moreSeeds: rest };
}
