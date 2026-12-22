import { datesOfWeek, isoWeekday, longDate } from "./dates";
import type { Day, DayType, Line, OffDayType, Placement } from "./types";

export type DayPlacement = Pick<Placement, "workingDays" | "holidays" | "schoolWeekdays" | "startDate" | "endDate">;

export const OFF_DAY_LABELS: Record<OffDayType, string> = {
  leave: "Leave",
  sick: "Sick",
  holiday: "Public holiday",
  school: "School day",
  rest: "Rest day",
};

export function blankReason(date: string, excludedOnDay: number): string {
  if (excludedOnDay > 0) return "Everything recorded on this day is on your excluded list.";
  return `No recorded activity on ${longDate(date)}. Add what you did, or mark the day as leave, holiday or school.`;
}

export function isOffDay(type: DayType): boolean {
  return type !== "worked" && type !== "blank";
}

export function computeDays(
  weekStart: string,
  placement: DayPlacement,
  overrides: Record<string, OffDayType>,
  lines: Line[],
  excludedByDay: Record<string, number>,
): Day[] {
  const datesWithLines = new Set(lines.map((line) => line.date));
  return datesOfWeek(weekStart)
    .filter((date) => {
      const working = placement.workingDays.includes(isoWeekday(date));
      return working || datesWithLines.has(date) || overrides[date] !== undefined;
    })
    .map((date) => dayStatus(date, placement, overrides, datesWithLines, excludedByDay[date] ?? 0));
}

export function dayStatus(
  date: string,
  placement: DayPlacement,
  overrides: Record<string, OffDayType>,
  datesWithLines: ReadonlySet<string>,
  excludedOnDay: number,
): Day {
  const override = overrides[date];
  if (override) return { date, type: override, blankReason: null };
  if (date < placement.startDate || date > placement.endDate) return { date, type: "rest", blankReason: null };
  const holiday = placement.holidays.find((entry) => entry.date === date);
  if (holiday && !datesWithLines.has(date)) return { date, type: "holiday", blankReason: null };
  if (!placement.workingDays.includes(isoWeekday(date)) && !datesWithLines.has(date)) {
    return { date, type: "rest", blankReason: null };
  }
  if (datesWithLines.has(date)) return { date, type: "worked", blankReason: null };
  if (placement.schoolWeekdays.includes(isoWeekday(date))) return { date, type: "school", blankReason: null };
  return { date, type: "blank", blankReason: blankReason(date, excludedOnDay) };
}

export function countableDays(days: Day[]): Day[] {
  return days.filter((day) => !isOffDay(day.type));
}
