import { describe, expect, it } from "vitest";
import { isOperatorOrigin, isOperatorProposalId, shareDescription } from "../shared/copy";
import { currentWeek, formatWeekLabelKo } from "../shared/week";

describe("operator origin and share copy", () => {
  it("detects seed ids and walks sourceProposalId chains without trusting proposerName", () => {
    expect(isOperatorProposalId("seed-candidate-lunch")).toBe(true);
    expect(isOperatorProposalId("visitor-uuid")).toBe(false);

    const byId = new Map([
      ["seed-candidate-lunch", { id: "seed-candidate-lunch", sourceProposalId: null }],
      ["carry-1", { id: "carry-1", sourceProposalId: "seed-candidate-lunch" }],
      ["carry-2", { id: "carry-2", sourceProposalId: "carry-1" }],
      ["visitor", { id: "visitor", sourceProposalId: null }],
    ]);
    const lookup = (id: string) => byId.get(id);

    expect(isOperatorOrigin(byId.get("seed-candidate-lunch")!, lookup)).toBe(true);
    expect(isOperatorOrigin(byId.get("carry-1")!, lookup)).toBe(true);
    expect(isOperatorOrigin(byId.get("carry-2")!, lookup)).toBe(true);
    expect(isOperatorOrigin({ id: "spoof", sourceProposalId: null }, lookup)).toBe(false);
  });

  it("uses operator example share wording only for operatorMade", () => {
    expect(shareDescription("운영자", true)).toBe("운영자가 올린 예시 후보예요. 1등이 되면 AI 봇 팀이 만들어요.");
    expect(shareDescription("운영자", false)).toBe("운영자 님이 만들어달라고 했어요. 1등이 되면 AI 봇 팀이 만들어요.");
    expect(shareDescription("방문객", false)).toContain("방문객 님이 만들어달라고 했어요.");
  });
});

describe("KST week clock", () => {
  it("opens Monday noon as the current voting week", () => {
    const week = currentWeek(new Date("2026-12-21T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.phase).toBe("voting");
    expect(week.voteOpen).toBe(true);
    expect(week.dDay).toBe(6);
    expect(week.startsAt).toBe("2026-12-20T15:00:00.000Z");
    expect(week.voteDeadlineAt).toBe("2026-12-25T14:59:59.000Z");
    expect(week.shipsAt).toBe("2026-12-27T12:00:00.000Z");
  });

  it("locks votes on Saturday and keeps Sunday as D-1", () => {
    const week = currentWeek(new Date("2026-12-26T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.phase).toBe("building");
    expect(week.voteOpen).toBe(false);
    expect(week.dDay).toBe(1);
  });

  it("rolls to next week at Sunday 21:00 KST", () => {
    const week = currentWeek(new Date("2026-12-27T12:00:00.000Z"));
    expect(week.id).toBe("2026-12-28");
    expect(week.phase).toBe("voting");
    expect(week.voteOpen).toBe(true);
    expect(week.dDay).toBe(7);
  });

  it("formats hall week labels as 월 일 주", () => {
    expect(formatWeekLabelKo("2027.01.04 주")).toBe("1월 4일 주");
    expect(formatWeekLabelKo("2026-12-28")).toBe("12월 28일 주");
  });
});
