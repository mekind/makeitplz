import { describe, expect, it } from "vitest";
import { currentWeek } from "../shared/week";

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
});
