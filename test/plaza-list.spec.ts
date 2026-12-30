import { describe, expect, it } from "vitest";
import { FEATURED_LAUNCH_CANDIDATE_IDS } from "../shared/copy";
import type { ProposalView } from "../shared/types";
import { splitPlazaCandidates } from "../src/lib/plazaList";

function proposal(partial: Partial<ProposalView> & Pick<ProposalView, "id" | "title">): ProposalView {
  return {
    weekId: "2026-12-28",
    detail: "",
    proposerName: "익명",
    status: "voting",
    impossibleReason: null,
    impossibleComment: null,
    voteCount: 0,
    carryCount: 0,
    carryRank: null,
    category: null,
    featureId: null,
    shippedAt: null,
    createdAt: "2026-12-30T00:00:00.000Z",
    operatorMade: false,
    ...partial,
  };
}

describe("splitPlazaCandidates", () => {
  it("keeps a 0-vote visitor proposal above featured seeds", () => {
    const featuredId = FEATURED_LAUNCH_CANDIDATE_IDS[0];
    const visible = [
      proposal({
        id: featuredId,
        title: "시드 1위 후보",
        voteCount: 5,
        operatorMade: true,
        createdAt: "2026-12-21T00:00:00.000Z",
      }),
      proposal({
        id: "visitor-new",
        title: "방문자 새 제안",
        voteCount: 0,
        createdAt: "2026-12-30T12:00:00.000Z",
      }),
      proposal({
        id: "seed-candidate-other",
        title: "접힌 시드",
        voteCount: 1,
        operatorMade: true,
      }),
    ];

    const { primary, moreSeeds } = splitPlazaCandidates(visible);

    expect(primary.map((item) => item.id)).toEqual(["visitor-new", featuredId]);
    expect(primary[0]?.voteCount).toBe(0);
    expect(moreSeeds.map((item) => item.id)).toEqual(["seed-candidate-other"]);
  });
});
