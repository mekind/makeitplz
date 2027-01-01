import { describe, expect, it } from "vitest";
import {
  isOperatorOrigin,
  isOperatorProposalId,
  PLAZA_RULES,
  PROPOSAL_APPROVAL_COPY,
  ROUND_1_THEME_NEXT_NOTE,
  shareDescription,
} from "../shared/copy";
import { ROUND_THEMES, roundTheme, roundThemeNextNote } from "../shared/themes";
import { buildCardHeadline } from "../shared/buildCard";
import {
  currentWeek,
  formatKstMdDowTime,
  formatWeekLabelKo,
  isPreLaunch,
  launchRoundNumber,
  preLaunchStatusText,
  preLaunchVoteMessage,
  SCHEDULE,
  submissionWeek,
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
    expect(shareDescription("운영자", true)).toBe("운영자가 올린 예시 후보예요. 1등은 AI 봇이 만들어 다음 주에 추가해요.");
    expect(shareDescription("운영자", false)).toBe("운영자 님이 만들어달라고 했어요. 1등은 AI 봇이 만들어 다음 주에 추가해요.");
    expect(shareDescription("방문객", false)).toContain("방문객 님이 만들어달라고 했어요.");
  });
});

describe("KST week clock", () => {
  it("keeps the pre-launch Friday deadline and Sunday 21:00 switch", () => {
    const week = currentWeek(new Date("2026-12-21T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.voteOpen).toBe(false);
    expect(week.voteDeadlineAt).toBe("2026-12-25T14:59:59.000Z");
    expect(week.switchesAt).toBe("2026-12-27T12:00:00.000Z");
  });

  it("routes pre-launch submissions to the first launch round", () => {
    const week = currentWeek(new Date("2026-12-26T03:00:00.000Z"));
    expect(week.id).toBe("2026-12-21");
    expect(week.voteOpen).toBe(false);
    expect(submissionWeek(new Date("2026-12-26T03:00:00.000Z")).id).toBe("2027-01-04");
    expect(submissionWeek(new Date("2027-01-02T02:59:59.000Z")).id).toBe("2027-01-04");
    expect(submissionWeek(new Date("2027-01-02T03:00:00.000Z")).id).toBe("2027-01-04");
  });

  it("rolls the pre-launch plaza at Sunday 21:00 KST but keeps votes closed", () => {
    const week = currentWeek(new Date("2026-12-27T12:00:00.000Z"));
    expect(week.id).toBe("2026-12-28");
    expect(week.voteOpen).toBe(false);
  });

  it("keeps the plaza on 2026-12-28 until 2027-01-02 12:00 KST", () => {
    const preLaunchWeek = weekTimesFromMondayId("2026-12-28");
    expect(preLaunchWeek.switchesAt).toBe(SCHEDULE.launchPlazaAt);
    expect(preLaunchWeek.shipsAt).toBe(SCHEDULE.launchPlazaAt);

    const beforeJob = currentWeek(new Date("2027-01-02T02:00:00.000Z")); // 11:00 KST
    expect(beforeJob.id).toBe("2026-12-28");
    expect(beforeJob.voteOpen).toBe(false);
    expect(beforeJob.switchesAt).toBe("2027-01-02T03:00:00.000Z");
    expect(isPreLaunch(new Date("2027-01-02T02:59:59.000Z"))).toBe(true);
    expect(preLaunchStatusText()).toContain("런칭 준비 중");
    expect(preLaunchStatusText()).toBe("런칭 준비 중 · 1회차 투표 1/2(토) 12:00 KST 시작");
    expect(preLaunchVoteMessage()).toContain("1회차 투표는");
    expect(preLaunchVoteMessage()).toContain("12:00 KST");

    const stillClosed = currentWeek(new Date("2027-01-02T02:59:59.000Z"));
    expect(stillClosed.id).toBe("2026-12-28");
    expect(stillClosed.voteOpen).toBe(false);

    const switched = currentWeek(new Date("2027-01-02T03:00:00.000Z"));
    expect(switched.id).toBe("2027-01-04");
    expect(switched.voteOpen).toBe(true);
    expect(switched.startsAt).toBe("2027-01-02T03:00:00.000Z");
    expect(switched.voteDeadlineAt).toBe("2027-01-08T14:59:59.000Z");
    expect(switched.label).toBe("1/2–1/8");
    expect(isPreLaunch(new Date("2027-01-02T03:00:00.000Z"))).toBe(false);
  });

  it("derives Friday close, Thursday ship, and next Friday deadline from SCHEDULE", () => {
    expect(SCHEDULE.final).toBe(true);
    expect(SCHEDULE.firstCloseDate).toBe("2027-01-08");
    expect(SCHEDULE.closeWeekday).toBe(5);
    expect(SCHEDULE.launchPlazaAt).toBe("2027-01-02T03:00:00.000Z");
    const rounds = [
      {
        id: "2027-01-04",
        startsAt: "2027-01-02T03:00:00.000Z",
        close: "2027-01-08T14:59:59.000Z",
        ship: "2027-01-14T12:00:00.000Z",
        deadline: "2027-01-15T14:59:59.000Z",
        label: "1/2–1/8",
      },
      {
        id: "2027-01-11",
        startsAt: "2027-01-08T15:00:00.000Z",
        close: "2027-01-15T14:59:59.000Z",
        ship: "2027-01-21T12:00:00.000Z",
        deadline: "2027-01-22T14:59:59.000Z",
        label: "1/9–1/15",
      },
      {
        id: "2027-01-18",
        startsAt: "2027-01-15T15:00:00.000Z",
        close: "2027-01-22T14:59:59.000Z",
        ship: "2027-01-28T12:00:00.000Z",
        deadline: "2027-01-29T14:59:59.000Z",
        label: "1/16–1/22",
      },
      {
        id: "2027-01-25",
        startsAt: "2027-01-22T15:00:00.000Z",
        close: "2027-01-29T14:59:59.000Z",
        ship: "2027-02-04T12:00:00.000Z",
        deadline: "2027-02-05T14:59:59.000Z",
        label: "1/23–1/29",
      },
    ];
    for (const round of rounds) {
      const times = weekTimesFromMondayId(round.id);
      expect(times.startsAt).toBe(round.startsAt);
      expect(times.voteDeadlineAt).toBe(round.close);
      expect(times.shipsAt).toBe(round.ship);
      expect(times.shipDeadlineAt).toBe(round.deadline);
      expect(times.switchesAt).toBe(round.close);
      expect(times.label).toBe(round.label);
    }
    expect(formatKstMdDowTime(weekTimesFromMondayId("2027-01-04").shipsAt)).toBe("1/14(목) 21:00");
    expect(trialCloseIso(4)).toBe("2027-01-29T14:59:59.000Z");
    expect(trialShipIso(4)).toBe("2027-02-04T12:00:00.000Z");
  });

  it("hands off at Saturday 00:00 KST after each Friday close through 2/5", () => {
    const points: Array<[string, string, boolean]> = [
      ["2027-01-02T02:59:59.000Z", "2026-12-28", false],
      ["2027-01-02T03:00:00.000Z", "2027-01-04", true],
      ["2027-01-08T14:59:59.000Z", "2027-01-04", true],
      ["2027-01-08T15:00:00.000Z", "2027-01-11", true],
      ["2027-01-15T14:59:59.000Z", "2027-01-11", true],
      ["2027-01-15T15:00:00.000Z", "2027-01-18", true],
      ["2027-01-22T14:59:59.000Z", "2027-01-18", true],
      ["2027-01-22T15:00:00.000Z", "2027-01-25", true],
      ["2027-01-29T14:59:59.000Z", "2027-01-25", true],
      ["2027-01-29T15:00:00.000Z", "2027-02-01", true],
      ["2027-02-05T14:59:59.000Z", "2027-02-01", true],
    ];
    for (const [iso, id, open] of points) {
      const week = currentWeek(new Date(iso));
      expect(week.id).toBe(id);
      expect(week.voteOpen).toBe(open);
    }
  });

  it("renders plaza rules from the final schedule config", () => {
    expect(PLAZA_RULES.summary).toBe("투표 4회 시험 운영(1/2~1/29) · 목요일 배포 목표 · 큰 기능은 축소 구현");
    expect(PLAZA_RULES.bullets[0]).toBe(
      "시험 운영: 2027-01-02(토)~2027-01-29(금)에 투표를 4회 진행합니다. 첫 회차는 1/2~1/8의 7일이고, 첫 배포는 1/14(목), 마지막 배포는 2/4(목)이 목표입니다.",
    );
    expect(PLAZA_RULES.bullets[1]).toContain("토요일부터 금요일까지");
    expect(PLAZA_RULES.bullets[1]).toContain("KST");
    expect(PLAZA_RULES.bullets[4]).toContain("스킵 회차");
    expect(PLAZA_RULES.bullets[4]).toContain("KST");
    expect(PLAZA_RULES.bullets[5]).toContain("2표 이내");
    expect(PLAZA_RULES.bullets[5]).toContain("그 이유를 공개");
    expect(PLAZA_RULES.bullets[5]).toContain("그 회차는");
  });

  it("lets shipped and delayed headlines win over fallback building", () => {
    const base = {
      weekId: "2027-01-04",
      weekLabel: "1/2–1/8",
      title: "차순위",
      proposalId: "b",
      featureId: "w00-pomodoro",
      shipsAt: "2027-01-14T12:00:00.000Z",
      shipDeadlineAt: "2027-01-15T14:59:59.000Z",
      delayed: false,
      excludedWinner: { id: "a", title: "원래 1등", reason: "time" as const, reasonLabel: "규모", comment: "어려움" },
      fallback: "building" as const,
      pickReason: null,
    };
    expect(buildCardHeadline({ ...base, phase: "shipped" }, Date.parse("2027-01-12T03:00:00.000Z"), "2027-01-11")).toBe(
      "지난 회차 1등 공개됨",
    );
    expect(
      buildCardHeadline({ ...base, phase: "winner", delayed: true }, Date.parse("2027-01-16T03:00:00.000Z"), "2027-01-11"),
    ).toBe("지난 회차 1등 공개 지연");
    expect(buildCardHeadline({ ...base, phase: "winner" }, Date.parse("2027-01-15T03:00:00.000Z"), "2027-01-11")).toContain(
      "KST 전까지 공개",
    );
    expect(buildCardHeadline({ ...base, weekId: "2027-01-04", phase: "winner" }, Date.parse("2027-01-20T03:00:00.000Z"), "2027-01-18")).toContain(
      "이전 회차",
    );
  });

  it("formats hall week labels from the voting window", () => {
    expect(formatWeekLabelKo("1/2–1/8")).toBe("1/2–1/8");
    expect(formatWeekLabelKo("2027-01-04")).toBe("1/2–1/8");
    expect(formatWeekLabelKo("2027.01.04 주")).toBe("1/2–1/8");
    expect(formatWeekLabelKo("2026-12-28")).toBe("12월 28일 주");
  });

  it("locks approval helper copy and round-1 theme", () => {
    expect(PROPOSAL_APPROVAL_COPY.on).toBe("확인 후 광장에 공개돼요");
    expect(PROPOSAL_APPROVAL_COPY.off).toBe("바로 광장에 올라가요");
    expect(ROUND_THEMES["2027-01-04"]?.label).toBe("쓸모없지만 웃긴 작은 기능");
    expect(roundTheme("2027-01-04")).toBe("쓸모없지만 웃긴 작은 기능");
    expect(roundThemeNextNote("2027-01-04")).toBe(ROUND_1_THEME_NEXT_NOTE);
    expect(ROUND_1_THEME_NEXT_NOTE).toBe("회차가 갈수록 더 큰 기능을 받아요. 2회차 주제는 1/9에 공개해요.");
    expect(roundTheme("2027-01-11")).toBeNull();
    expect(roundThemeNextNote("2027-01-11")).toBeNull();
    expect(launchRoundNumber("2027-01-04")).toBe(1);
    expect(launchRoundNumber("2027-01-11")).toBe(2);
  });
});
