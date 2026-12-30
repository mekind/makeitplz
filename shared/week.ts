import type { WeekView } from "./types";

interface Ymd {
  year: number;
  month: number;
  day: number;
}

/** 이 주(월요일 id)부터 지난주 1등 제작 카드를 보여 줍니다. 그 전 시험 투표는 제작 주로 치지 않습니다. */
export const FIRST_BUILD_WEEK_ID = "2027-01-04";

/** 마감이 지난 미배포 1등을 광장에 남겨 두는 최대 주 수. */
export const BUILD_LOOKBACK_WEEKS = 2;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function kstParts(now: Date): Ymd & { hour: number; minute: number; second: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "0";
  let hour = Number(read("hour"));
  if (hour === 24) hour = 0;
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    hour,
    minute: Number(read("minute")),
    second: Number(read("second")),
  };
}

export function addDays(year: number, month: number, day: number, days: number): Ymd {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function kstInstant(year: number, month: number, day: number, hour: number, minute: number, second: number): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - 9, minute, second));
}

function formatId(date: Ymd): string {
  return `${date.year}-${pad(date.month)}-${pad(date.day)}`;
}

function parseMondayId(id: string): Ymd {
  const [year, month, day] = id.split("-").map(Number);
  return { year, month, day };
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

function weekdayKo(date: Ymd): string {
  return WEEKDAY_KO[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()] ?? "";
}

/** 주차 id에서 일정 시각을 계산합니다. 저장된 weeks.ships_at 은 쓰지 않습니다. */
export function weekTimesFromMondayId(id: string): Pick<
  WeekView,
  "id" | "label" | "startsAt" | "voteDeadlineAt" | "shipsAt" | "shipDeadlineAt" | "switchesAt"
> {
  const monday = parseMondayId(id);
  const friday = addDays(monday.year, monday.month, monday.day, 4);
  const sunday = addDays(monday.year, monday.month, monday.day, 6);
  const shipThursday = addDays(monday.year, monday.month, monday.day, 10);
  const shipFriday = addDays(monday.year, monday.month, monday.day, 11);
  return {
    id: formatId(monday),
    label: `${monday.year}.${pad(monday.month)}.${pad(monday.day)} 주`,
    startsAt: kstInstant(monday.year, monday.month, monday.day, 0, 0, 0).toISOString(),
    voteDeadlineAt: kstInstant(friday.year, friday.month, friday.day, 23, 59, 59).toISOString(),
    shipsAt: kstInstant(shipThursday.year, shipThursday.month, shipThursday.day, 21, 0, 0).toISOString(),
    shipDeadlineAt: kstInstant(shipFriday.year, shipFriday.month, shipFriday.day, 23, 59, 59).toISOString(),
    switchesAt: kstInstant(sunday.year, sunday.month, sunday.day, 21, 0, 0).toISOString(),
  };
}

export function isBuildWeekId(id: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(id) && id >= FIRST_BUILD_WEEK_ID;
}

function buildWeek(monday: Ymd, today: Ymd): WeekView {
  const times = weekTimesFromMondayId(formatId(monday));
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const ship = kstParts(new Date(times.shipsAt));
  const shipUtc = Date.UTC(ship.year, ship.month - 1, ship.day);
  const dDay = Math.round((shipUtc - todayUtc) / 86_400_000);
  return {
    ...times,
    phase: "voting",
    dDay,
    voteOpen: true,
  };
}

/** 광장에 보여줄 주. 일요일 21:00 KST 가 지나면 다음 월요일 주로 넘어갑니다. */
export function currentWeek(now = new Date()): WeekView {
  const parts = kstParts(now);
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  let monday = addDays(parts.year, parts.month, parts.day, -((weekday + 6) % 7));
  let week = buildWeek(monday, parts);
  if (now.getTime() >= Date.parse(week.switchesAt)) {
    monday = addDays(monday.year, monday.month, monday.day, 7);
    week = buildWeek(monday, parts);
  }
  const voteOpen = now.getTime() <= Date.parse(week.voteDeadlineAt);
  return { ...week, voteOpen, phase: voteOpen ? "voting" : "building" };
}

export function shiftWeekId(id: string, days: number): string {
  const monday = parseMondayId(id);
  return formatId(addDays(monday.year, monday.month, monday.day, days));
}

export function weekFromMondayId(id: string): WeekView {
  const monday = parseMondayId(id);
  return currentWeek(kstInstant(monday.year, monday.month, monday.day, 12, 0, 0));
}

/** 투표가 열린 주. 주말에는 다음 주 광장으로 제안을 넣습니다. */
export function submissionWeek(now = new Date()): WeekView {
  const current = currentWeek(now);
  if (current.voteOpen) return current;
  return weekFromMondayId(shiftWeekId(current.id, 7));
}

export function kstDayStartIso(now = new Date()): string {
  const parts = kstParts(now);
  return kstInstant(parts.year, parts.month, parts.day, 0, 0, 0).toISOString();
}

export function calendarDDay(iso: string, now = new Date()): number {
  const today = kstParts(now);
  const target = kstParts(new Date(iso));
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const targetUtc = Date.UTC(target.year, target.month - 1, target.day);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function formatKst(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = kstParts(new Date(iso));
  return `${parts.year}.${pad(parts.month)}.${pad(parts.day)}`;
}

/** 광장 목록용 짧은 날짜 (MM.DD). */
export function formatKstShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = kstParts(new Date(iso));
  return `${pad(parts.month)}.${pad(parts.day)}`;
}

/** 예: 1/14(목) 21:00 */
export function formatKstMdDowTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = kstParts(new Date(iso));
  return `${parts.month}/${parts.day}(${weekdayKo(parts)}) ${pad(parts.hour)}:${pad(parts.minute)}`;
}

/** Hall display: "1월 4일 주" from a week label or monday id / ISO. */
export function formatWeekLabelKo(labelOrIso: string | null | undefined): string {
  if (!labelOrIso) return "";
  const fromLabel = labelOrIso.match(/^(\d{4})\.(\d{2})\.(\d{2})\s*주$/);
  if (fromLabel) {
    return `${Number(fromLabel[2])}월 ${Number(fromLabel[3])}일 주`;
  }
  const fromId = labelOrIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (fromId) {
    return `${Number(fromId[2])}월 ${Number(fromId[3])}일 주`;
  }
  try {
    const parts = kstParts(new Date(labelOrIso));
    if (!Number.isNaN(parts.year)) return `${parts.month}월 ${parts.day}일 주`;
  } catch {
    // fall through
  }
  return labelOrIso;
}
