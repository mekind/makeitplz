import type { WeekView } from "./types";

interface Ymd {
  year: number;
  month: number;
  day: number;
}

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

function buildWeek(monday: Ymd, today: Ymd): WeekView {
  const friday = addDays(monday.year, monday.month, monday.day, 4);
  const sunday = addDays(monday.year, monday.month, monday.day, 6);
  const startsAt = kstInstant(monday.year, monday.month, monday.day, 0, 0, 0);
  const voteDeadlineAt = kstInstant(friday.year, friday.month, friday.day, 23, 59, 59);
  const shipsAt = kstInstant(sunday.year, sunday.month, sunday.day, 21, 0, 0);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const shipUtc = Date.UTC(sunday.year, sunday.month - 1, sunday.day);
  const dDay = Math.round((shipUtc - todayUtc) / 86_400_000);
  return {
    id: formatId(monday),
    label: `${monday.year}.${pad(monday.month)}.${pad(monday.day)} 주`,
    startsAt: startsAt.toISOString(),
    voteDeadlineAt: voteDeadlineAt.toISOString(),
    shipsAt: shipsAt.toISOString(),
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
  if (now.getTime() >= Date.parse(week.shipsAt)) {
    monday = addDays(monday.year, monday.month, monday.day, 7);
    week = buildWeek(monday, parts);
  }
  const voteOpen = now.getTime() <= Date.parse(week.voteDeadlineAt);
  return { ...week, voteOpen, phase: voteOpen ? "voting" : "building" };
}

export function shiftWeekId(id: string, days: number): string {
  const [year, month, day] = id.split("-").map(Number);
  return formatId(addDays(year, month, day, days));
}

export function weekFromMondayId(id: string): WeekView {
  const [year, month, day] = id.split("-").map(Number);
  return currentWeek(kstInstant(year, month, day, 12, 0, 0));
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

export function calendarDDay(shipsAtIso: string, now = new Date()): number {
  const today = kstParts(now);
  const ship = kstParts(new Date(shipsAtIso));
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const shipUtc = Date.UTC(ship.year, ship.month - 1, ship.day);
  return Math.round((shipUtc - todayUtc) / 86_400_000);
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
