import type { WeekView } from "./types";

interface Ymd {
  year: number;
  month: number;
  day: number;
}

/**
 * 확정 일정. 마감·배포·광장 전환 시각의 단일 소스입니다.
 * 런칭 이후 투표는 토–금, 금요일 23:59:59 KST 마감입니다.
 */
export const SCHEDULE = {
  final: true,
  launchDate: "2027-01-04",
  /** 런칭 전 광장은 2026-12-28 회차를 보여 주고, 이 시각에 1회차로 넘어갑니다. */
  launchPlazaAt: "2027-01-02T03:00:00.000Z",
  firstCloseDate: "2027-01-08",
  closeWeekday: 5,
  closeHour: 23,
  closeMinute: 59,
  closeSecond: 59,
  shipHour: 21,
  shipMinute: 0,
  trialRounds: 4,
} as const;

/** 이 주(월요일 id)부터 지난주 1등 제작 카드를 보여 줍니다. */
export const FIRST_BUILD_WEEK_ID = SCHEDULE.launchDate;

/** 마감이 지난 미배포 1등을 광장에 남겨 두는 최대 주 수. */
export const BUILD_LOOKBACK_WEEKS = 2;

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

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

function weekdayIndex(date: Ymd): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

function weekdayKo(date: Ymd): string {
  return WEEKDAY_KO[weekdayIndex(date)] ?? "";
}

export function isGridWeekId(id: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(id);
}

export function isLaunchWeekId(id: string): boolean {
  return isGridWeekId(id) && id >= SCHEDULE.launchDate;
}

export function isBuildWeekId(id: string): boolean {
  return isLaunchWeekId(id);
}

function closeInstantOn(date: Ymd): Date {
  return kstInstant(date.year, date.month, date.day, SCHEDULE.closeHour, SCHEDULE.closeMinute, SCHEDULE.closeSecond);
}

function sundayOfMonday(monday: Ymd): Ymd {
  return addDays(monday.year, monday.month, monday.day, 6);
}

function closeDateForMonday(monday: Ymd): Ymd {
  const delta = (SCHEDULE.closeWeekday - 1 + 7) % 7;
  return addDays(monday.year, monday.month, monday.day, delta);
}

function formatWindowLabel(start: Ymd, end: Ymd): string {
  return `${start.month}/${start.day}–${end.month}/${end.day}`;
}

/** (close, nextClose] 안의 목요일 21:00 KST. */
function shipTargetAfter(close: Date, nextClose: Date): Date {
  const start = kstParts(close);
  for (let offset = 0; offset <= 8; offset += 1) {
    const day = addDays(start.year, start.month, start.day, offset);
    if (weekdayIndex(day) !== 4) continue;
    const ship = kstInstant(day.year, day.month, day.day, SCHEDULE.shipHour, SCHEDULE.shipMinute, 0);
    if (ship.getTime() > close.getTime() && ship.getTime() <= nextClose.getTime()) return ship;
  }
  return kstInstant(start.year, start.month, start.day, SCHEDULE.shipHour, SCHEDULE.shipMinute, 0);
}

function preLaunchMondayId(): string {
  const launchMonday = parseMondayId(SCHEDULE.launchDate);
  return formatId(addDays(launchMonday.year, launchMonday.month, launchMonday.day, -7));
}

function legacyWeekTimes(monday: Ymd): Pick<
  WeekView,
  "id" | "label" | "startsAt" | "voteDeadlineAt" | "shipsAt" | "shipDeadlineAt" | "switchesAt"
> {
  const friday = addDays(monday.year, monday.month, monday.day, 4);
  const sunday = sundayOfMonday(monday);
  const id = formatId(monday);
  const sundayShip = kstInstant(sunday.year, sunday.month, sunday.day, 21, 0, 0).toISOString();
  // 런칭 직전 회차는 광장 전환·표시를 launchPlazaAt에 맞춥니다.
  const switchAt = id === preLaunchMondayId() ? SCHEDULE.launchPlazaAt : sundayShip;
  return {
    id,
    label: `${monday.year}.${pad(monday.month)}.${pad(monday.day)} 주`,
    startsAt: kstInstant(monday.year, monday.month, monday.day, 0, 0, 0).toISOString(),
    voteDeadlineAt: kstInstant(friday.year, friday.month, friday.day, 23, 59, 59).toISOString(),
    shipsAt: switchAt,
    shipDeadlineAt: switchAt,
    switchesAt: switchAt,
  };
}

function launchWeekTimes(monday: Ymd): Pick<
  WeekView,
  "id" | "label" | "startsAt" | "voteDeadlineAt" | "shipsAt" | "shipDeadlineAt" | "switchesAt"
> {
  const closeDay = closeDateForMonday(monday);
  const close = closeInstantOn(closeDay);
  const nextMonday = addDays(monday.year, monday.month, monday.day, 7);
  const nextClose = closeInstantOn(closeDateForMonday(nextMonday));
  const shipsAt = shipTargetAfter(close, nextClose);
  const isFirst = formatId(monday) === SCHEDULE.launchDate;
  const launchParts = kstParts(new Date(SCHEDULE.launchPlazaAt));
  const windowStart = isFirst
    ? { year: launchParts.year, month: launchParts.month, day: launchParts.day }
    : addDays(closeDay.year, closeDay.month, closeDay.day, -6);
  const startsAt = isFirst
    ? SCHEDULE.launchPlazaAt
    : kstInstant(windowStart.year, windowStart.month, windowStart.day, 0, 0, 0).toISOString();
  return {
    id: formatId(monday),
    label: formatWindowLabel(windowStart, closeDay),
    startsAt,
    voteDeadlineAt: close.toISOString(),
    shipsAt: shipsAt.toISOString(),
    shipDeadlineAt: nextClose.toISOString(),
    switchesAt: close.toISOString(),
  };
}

/** 주차 id에서 일정 시각을 계산합니다. 저장된 vote_deadline_at / ships_at 은 쓰지 않습니다. */
export function weekTimesFromMondayId(id: string): Pick<
  WeekView,
  "id" | "label" | "startsAt" | "voteDeadlineAt" | "shipsAt" | "shipDeadlineAt" | "switchesAt"
> {
  const monday = parseMondayId(id);
  if (isLaunchWeekId(id)) return launchWeekTimes(monday);
  return legacyWeekTimes(monday);
}

export function derivedVoteDeadlineAt(weekId: string, stored?: string | null): string | null {
  if (isGridWeekId(weekId)) return weekTimesFromMondayId(weekId).voteDeadlineAt;
  return stored ?? null;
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

function mondayOf(parts: Ymd): Ymd {
  const weekday = weekdayIndex(parts);
  return addDays(parts.year, parts.month, parts.day, -((weekday + 6) % 7));
}

function launchRoundMonday(now: Date): Ymd {
  const first = parseMondayId(SCHEDULE.launchDate);
  let monday = first;
  for (let round = 0; round < 520; round += 1) {
    const times = launchWeekTimes(monday);
    if (now.getTime() <= Date.parse(times.voteDeadlineAt)) return monday;
    monday = addDays(monday.year, monday.month, monday.day, 7);
  }
  return monday;
}

export function isPreLaunch(now = new Date()): boolean {
  return now.getTime() < Date.parse(SCHEDULE.launchPlazaAt);
}

/** 1회차 투표 시작 시각 문구. SCHEDULE.launchPlazaAt 기준. */
export function formatLaunchPlazaStart(): string {
  return `${formatKstMdDowTime(SCHEDULE.launchPlazaAt)} KST`;
}

/** 광장 상태줄용 런칭 준비 문구. */
export function preLaunchStatusText(): string {
  return `런칭 준비 중 · 1회차 투표 ${formatLaunchPlazaStart()} 시작`;
}

/** 사전 런칭 주 투표 거절 메시지. */
export function preLaunchVoteMessage(): string {
  return `1회차 투표는 ${formatLaunchPlazaStart()}에 시작해요.`;
}

/** 광장에 보여줄 회차. 런칭 전에는 일요일 21:00, 이후에는 금요일 23:59 마감과 동시에 다음 회차로 넘어갑니다. */
export function currentWeek(now = new Date()): WeekView {
  const parts = kstParts(now);
  if (isPreLaunch(now)) {
    let monday = mondayOf(parts);
    let week = buildWeek(monday, parts);
    if (now.getTime() >= Date.parse(week.switchesAt)) {
      monday = addDays(monday.year, monday.month, monday.day, 7);
      week = buildWeek(monday, parts);
    }
    // 런칭 광장 전환 전까지는 전시만 — 투표는 1회차 시작 시각에 엽니다.
    return { ...week, voteOpen: false, phase: "building" };
  }
  const monday = launchRoundMonday(now);
  const week = buildWeek(monday, parts);
  const voteOpen = now.getTime() <= Date.parse(week.voteDeadlineAt);
  return { ...week, voteOpen, phase: voteOpen ? "voting" : "building" };
}

export function shiftWeekId(id: string, days: number): string {
  const monday = parseMondayId(id);
  return formatId(addDays(monday.year, monday.month, monday.day, days));
}

export function weekFromMondayId(id: string): WeekView {
  const monday = parseMondayId(id);
  const times = weekTimesFromMondayId(id);
  const noon = kstInstant(monday.year, monday.month, monday.day, 12, 0, 0);
  const probe = isLaunchWeekId(id) ? new Date(Math.max(noon.getTime(), Date.parse(times.startsAt))) : noon;
  const week = currentWeek(probe);
  if (week.id === id) return week;
  return { ...times, phase: "voting", dDay: 0, voteOpen: true };
}

/** 투표가 열린 주. 런칭 전에는 1회차(launchDate)로 넣고, 이후 마감 뒤에는 다음 회차로 넣습니다. */
export function submissionWeek(now = new Date()): WeekView {
  if (isPreLaunch(now)) return weekFromMondayId(SCHEDULE.launchDate);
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

export function formatKstShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = kstParts(new Date(iso));
  return `${pad(parts.month)}.${pad(parts.day)}`;
}

export function formatKstMdDowTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const parts = kstParts(new Date(iso));
  return `${parts.month}/${parts.day}(${weekdayKo(parts)}) ${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function formatCloseClock(): string {
  return `${pad(SCHEDULE.closeHour)}:${pad(SCHEDULE.closeMinute)}`;
}

export function closeWeekdayKo(): string {
  return WEEKDAY_KO[SCHEDULE.closeWeekday] ?? weekdayKo(parseMondayId(SCHEDULE.firstCloseDate));
}

export function openWeekdayKo(): string {
  return WEEKDAY_KO[(SCHEDULE.closeWeekday + 1) % 7] ?? "";
}

export function formatShipClock(): string {
  return `${pad(SCHEDULE.shipHour)}:${pad(SCHEDULE.shipMinute)}`;
}

export function trialCloseIso(round: number): string {
  const first = parseMondayId(SCHEDULE.launchDate);
  const monday = addDays(first.year, first.month, first.day, 7 * (round - 1));
  return weekTimesFromMondayId(formatId(monday)).voteDeadlineAt;
}

export function trialShipIso(round: number): string {
  const first = parseMondayId(SCHEDULE.launchDate);
  const monday = addDays(first.year, first.month, first.day, 7 * (round - 1));
  return weekTimesFromMondayId(formatId(monday)).shipsAt;
}

/** 1-based launch round number from a Monday week id. Non-launch ids → null. */
export function launchRoundNumber(weekId: string): number | null {
  if (!isLaunchWeekId(weekId)) return null;
  const first = parseMondayId(SCHEDULE.launchDate);
  const monday = parseMondayId(weekId);
  const days =
    (Date.UTC(monday.year, monday.month - 1, monday.day) - Date.UTC(first.year, first.month - 1, first.day)) /
    86_400_000;
  if (!Number.isInteger(days) || days < 0 || days % 7 !== 0) return null;
  return days / 7 + 1;
}

/** Hall display: voting window for launch rounds, or "M월 D일 주" for pre-launch labels. */
export function formatWeekLabelKo(labelOrIso: string | null | undefined): string {
  if (!labelOrIso) return "";
  if (/^\d{1,2}\/\d{1,2}–\d{1,2}\/\d{1,2}$/.test(labelOrIso)) return labelOrIso;
  const fromLabel = labelOrIso.match(/^(\d{4})\.(\d{2})\.(\d{2})\s*주$/);
  if (fromLabel) {
    const id = `${fromLabel[1]}-${fromLabel[2]}-${fromLabel[3]}`;
    if (isLaunchWeekId(id)) return weekTimesFromMondayId(id).label;
    return `${Number(fromLabel[2])}월 ${Number(fromLabel[3])}일 주`;
  }
  const fromId = labelOrIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (fromId) {
    if (isLaunchWeekId(labelOrIso)) return weekTimesFromMondayId(labelOrIso).label;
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
