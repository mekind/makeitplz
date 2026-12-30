import { describe, expect, it } from "vitest";
import { isOperatorOrigin, isOperatorProposalId, PLAZA_RULES, shareDescription } from "../shared/copy";
import { buildCardHeadline } from "../shared/buildCard";
import {
  currentWeek,
  formatKstMdDowTime,
  formatWeekLabelKo,
  SCHEDULE,
  trialCloseIso,
  trialShipIso,
  weekTimesFromMondayId,
} from "../shared/week";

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
    expect(shareDescription("운영자", true)).toBe("운영자가 올린 예시 후보예요. 말만 해요. 일요일에 만들어요.");
    expect(shareDescription("운영자", false)).toBe("운영자 님이 만들어달라고 했어요. 말만 해요. 일요일에 만들어요.");
    expect(shareDescription("방문객", false)).toContain("방문객 님이 만들어달라고 했어요.");
  });
});

describe("KST week clock", () => {
  it("keeps the pre-launch Friday deadline and Sunday 21:00 switch", () => {
    const week = currentWeek(new Date("2026-12-21T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.voteOpen).toBe(true);
    expect(week.voteDeadlineAt).toBe("2026-12-25T14:59:59.000Z");
    expect(week.switchesAt).toBe("2026-12-27T12:00:00.000Z");
  });

  it("locks pre-launch votes on Saturday", () => {
    const week = currentWeek(new Date("2026-12-26T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.voteOpen).toBe(false);
  });

  it("rolls the pre-launch plaza at Sunday 21:00 KST", () => {
    const week = currentWeek(new Date("2026-12-27T12:00:00.000Z"));
    expect(week.id).toBe("2026-12-28");
    expect(week.voteOpen).toBe(true);
  });

  it("keeps the plaza on 2026-12-28 until 2027-01-03 21:00 KST", () => {
    const beforeJob = currentWeek(new Date("2027-01-03T11:00:00.000Z"));
    expect(beforeJob.id).toBe("2026-12-28");
    const switched = currentWeek(new Date("2027-01-03T12:00:00.000Z"));
    expect(switched.id).toBe("2027-01-04");
    expect(switched.voteOpen).toBe(true);
    expect(switched.voteDeadlineAt).toBe("2027-01-10T14:59:59.000Z");
  });

  it("closes launch rounds on Sunday 23:59 and ships the following Thursday", () => {
    expect(SCHEDULE.final).toBe(true);
    const times = weekTimesFromMondayId("2027-01-04");
    expect(times.voteDeadlineAt).toBe("2027-01-10T14:59:59.000Z");
    expect(times.shipsAt).toBe("2027-01-14T12:00:00.000Z");
    expect(times.shipDeadlineAt).toBe("2027-01-17T14:59:59.000Z");
    expect(times.switchesAt).toBe(times.voteDeadlineAt);
    expect(formatKstMdDowTime(times.shipsAt)).toBe("1/14(목) 21:00");
    expect(trialCloseIso(4)).toBe("2027-01-31T14:59:59.000Z");
    expect(trialShipIso(4)).toBe("2027-02-04T12:00:00.000Z");
  });

  it("opens the next round immediately after Sunday 23:59 KST", () => {
    const stillOpen = currentWeek(new Date("2027-01-10T14:59:59.000Z"));
    expect(stillOpen.id).toBe("2027-01-04");
    expect(stillOpen.voteOpen).toBe(true);
    const next = currentWeek(new Date("2027-01-10T15:00:00.000Z"));
    expect(next.id).toBe("2027-01-11");
    expect(next.voteOpen).toBe(true);
  });

  it("renders plaza rules from the final schedule config", () => {
    expect(PLAZA_RULES.summary).toBe("투표 4회 시험 운영(1/4~1/31) · 목요일 배포 목표 · 큰 기능은 축소 구현");
    expect(PLAZA_RULES.bullets[0]).toContain("2027-01-31(일)");
    expect(PLAZA_RULES.bullets[1]).toContain("일요일 23:59");
    expect(PLAZA_RULES.bullets.join("\n")).not.toContain("회차");
  });

  it("lets shipped and delayed headlines win over fallback building", () => {
    const base = {
      weekId: "2027-01-04",
      weekLabel: "2027.01.04 주",
      title: "차순위",
      proposalId: "b",
      featureId: "w00-pomodoro",
      shipsAt: "2027-01-14T12:00:00.000Z",
      shipDeadlineAt: "2027-01-17T14:59:59.000Z",
      delayed: false,
      excludedWinner: { id: "a", title: "원래 1등", reason: "time" as const, reasonLabel: "규모", comment: "어려움" },
      fallback: "building" as const,
    };
    expect(buildCardHeadline({ ...base, phase: "shipped" }, Date.parse("2027-01-12T03:00:00.000Z"), "2027-01-11")).toBe(
      "지난주 1등 공개됨",
    );
    expect(
      buildCardHeadline({ ...base, phase: "winner", delayed: true }, Date.parse("2027-01-18T03:00:00.000Z"), "2027-01-11"),
    ).toBe("지난주 1등 공개 지연");
    expect(buildCardHeadline({ ...base, phase: "winner" }, Date.parse("2027-01-15T03:00:00.000Z"), "2027-01-11")).toContain(
      "전까지 공개",
    );
    expect(buildCardHeadline({ ...base, weekId: "2027-01-04", phase: "winner" }, Date.parse("2027-01-20T03:00:00.000Z"), "2027-01-18")).toContain(
      "이전 주",
    );
  });

  it("formats hall week labels as 월 일 주", () => {
    expect(formatWeekLabelKo("2027.01.04 주")).toBe("1월 4일 주");
    expect(formatWeekLabelKo("2026-12-28")).toBe("12월 28일 주");
  });
});
