import { describe, expect, it } from "vitest";
import { FEATURED_LAUNCH_CANDIDATE_IDS } from "../shared/copy";
import type { ProposalView } from "../shared/types";
import { leadingVoteIds, splitPlazaCandidates } from "../src/lib/plazaList";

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
  const featuredId = FEATURED_LAUNCH_CANDIDATE_IDS[0];

  it("orders 인기순 by votes, and on ties puts visitors before featured seeds", () => {
    const visible = [
      proposal({
        id: featuredId,
        title: "시드 동점",
        voteCount: 2,
        operatorMade: true,
        createdAt: "2026-12-21T00:00:00.000Z",
      }),
      proposal({
        id: "visitor-tie",
        title: "방문자 동점",
        voteCount: 2,
        createdAt: "2026-12-30T12:00:00.000Z",
      }),
      proposal({
        id: "visitor-low",
        title: "방문자 낮은 표",
        voteCount: 0,
        createdAt: "2026-12-30T13:00:00.000Z",
      }),
      proposal({
        id: "seed-candidate-other",
        title: "접힌 시드",
        voteCount: 9,
        operatorMade: true,
      }),
    ];

    const { primary, moreSeeds } = splitPlazaCandidates(visible, "votes");

    expect(primary.map((item) => item.id)).toEqual(["visitor-tie", featuredId, "visitor-low"]);
    expect(moreSeeds.map((item) => item.id)).toEqual(["seed-candidate-other"]);
  });

  it("orders 최신순 by createdAt and still folds non-featured seeds", () => {
    const visible = [
      proposal({ id: featuredId, title: "시드", voteCount: 5, operatorMade: true, createdAt: "2026-12-21T00:00:00.000Z" }),
      proposal({ id: "visitor-old", title: "옛 방문", voteCount: 0, createdAt: "2026-12-29T00:00:00.000Z" }),
      proposal({ id: "visitor-new", title: "새 방문", voteCount: 0, createdAt: "2026-12-30T12:00:00.000Z" }),
      proposal({ id: "seed-candidate-other", title: "접힌", voteCount: 1, operatorMade: true, createdAt: "2026-12-20T00:00:00.000Z" }),
    ];

    const { primary, moreSeeds } = splitPlazaCandidates(visible, "new");
    expect(primary.map((item) => item.id)).toEqual(["visitor-new", "visitor-old", featuredId]);
    expect(moreSeeds.map((item) => item.id)).toEqual(["seed-candidate-other"]);
  });
});

describe("leadingVoteIds", () => {
  it("marks every top vote-getter when tied above zero", () => {
    const ids = leadingVoteIds([
      proposal({ id: "a", title: "A", voteCount: 3 }),
      proposal({ id: "b", title: "B", voteCount: 3 }),
      proposal({ id: "c", title: "C", voteCount: 1 }),
    ]);
    expect([...ids].sort()).toEqual(["a", "b"]);
  });

  it("returns empty when everyone has zero votes", () => {
    expect(leadingVoteIds([proposal({ id: "a", title: "A", voteCount: 0 })])).toEqual(new Set());
  });
});
