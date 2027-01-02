import { describe, expect, it } from "vitest";
import { FEATURED_LAUNCH_CANDIDATE_IDS } from "../shared/copy";
import type { ProposalView } from "../shared/types";
import { isAllZeroRound, leadingVoteIds, plazaBoardLists, splitPlazaCandidates } from "../src/lib/plazaList";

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

describe("all-zero plaza expansion", () => {
  it("detects an all-zero round and unfolds moreSeeds into the primary list", () => {
    const zero = [
      proposal({ id: "a", title: "A", voteCount: 0 }),
      proposal({ id: "seed-candidate-other", title: "시드", voteCount: 0, operatorMade: true }),
    ];
    expect(isAllZeroRound(zero)).toBe(true);
    expect(isAllZeroRound([proposal({ id: "a", title: "A", voteCount: 1 })])).toBe(false);
    expect(isAllZeroRound([])).toBe(false);

    const { primary, moreSeeds } = splitPlazaCandidates(zero, "votes");
    const expanded = plazaBoardLists(primary, moreSeeds, true);
    expect(expanded.boardMoreSeeds).toEqual([]);
    expect(expanded.boardPrimary.map((item) => item.id).sort()).toEqual(["a", "seed-candidate-other"]);
    const voted = plazaBoardLists(primary, moreSeeds, false);
    expect(voted.boardMoreSeeds).toEqual([]);
    expect(voted.boardPrimary.map((item) => item.id).sort()).toEqual(["a", "seed-candidate-other"]);
  });

  it("keeps all ten launch seeds on the board after the first votes", () => {
    const ids = [
      "seed-candidate-terminal",
      "seed-candidate-lunch",
      "seed-candidate-converter",
      "seed-candidate-salary",
      "seed-candidate-click",
      "seed-candidate-bubble",
      "seed-candidate-fortune",
      "seed-candidate-balance",
      "seed-candidate-win98",
      "seed-candidate-lofi",
    ];
    const visible = ids.map((id, index) =>
      proposal({
        id,
        title: id,
        voteCount: index === 0 ? 2 : index === 1 ? 1 : 0,
        operatorMade: true,
      }),
    );
    const { primary, moreSeeds } = splitPlazaCandidates(visible, "votes");
    expect(moreSeeds).toHaveLength(7);
    const board = plazaBoardLists(primary, moreSeeds, false);
    expect(board.boardMoreSeeds).toEqual([]);
    expect(board.boardPrimary).toHaveLength(10);
    expect(board.boardPrimary.map((item) => item.id).sort()).toEqual([...ids].sort());
  });

  it("moves a newly voted example above featured seeds that still have fewer votes", () => {
    const visible = [
      proposal({
        id: "seed-candidate-terminal",
        title: "터미널",
        voteCount: 0,
        operatorMade: true,
        createdAt: "2026-12-21T00:10:00.000Z",
      }),
      proposal({
        id: "seed-candidate-lunch",
        title: "점심",
        voteCount: 0,
        operatorMade: true,
        createdAt: "2026-12-21T00:11:00.000Z",
      }),
      proposal({
        id: "seed-candidate-converter",
        title: "변환기",
        voteCount: 0,
        operatorMade: true,
        createdAt: "2026-12-21T00:12:00.000Z",
      }),
      proposal({
        id: "seed-candidate-salary",
        title: "월급",
        voteCount: 1,
        operatorMade: true,
        createdAt: "2026-12-21T00:13:00.000Z",
      }),
    ];
    expect(isAllZeroRound(visible)).toBe(false);
    expect([...leadingVoteIds(visible)]).toEqual(["seed-candidate-salary"]);
    const { primary, moreSeeds } = splitPlazaCandidates(visible, "votes");
    const board = plazaBoardLists(primary, moreSeeds, false, "votes");
    expect(board.boardMoreSeeds).toEqual([]);
    expect(board.boardPrimary.map((item) => item.id)).toEqual([
      "seed-candidate-salary",
      "seed-candidate-terminal",
      "seed-candidate-lunch",
      "seed-candidate-converter",
    ]);
  });
});
