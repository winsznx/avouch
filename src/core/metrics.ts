import { longDate } from "./dates";
import { countableDays } from "./days";
import type { Day, Line, Objective, OffDayType, Week } from "./types";
import type { ReviewSummary } from "../shared/api";

export function isSignedStatus(week: Pick<Week, "status">): boolean {
  return week.status === "signed" || week.status === "locked";
}

export function latestVersions(weeks: Week[]): Week[] {
  const latest = new Map<number, Week>();
  for (const week of weeks) {
    const current = latest.get(week.weekIndex);
    if (!current || week.version > current.version) latest.set(week.weekIndex, week);
  }
  return [...latest.values()].sort((a, b) => a.weekIndex - b.weekIndex);
}

export function latestSigned(weeks: Week[]): Week[] {
  const signed = new Map<number, Week>();
  for (const week of weeks) {
    if (!isSignedStatus(week)) continue;
    const current = signed.get(week.weekIndex);
    if (!current || week.version > current.version) signed.set(week.weekIndex, week);
  }
  return [...signed.values()].sort((a, b) => a.weekIndex - b.weekIndex);
}

export function sumHours(lines: Line[]): number {
  return lines.reduce((sum, line) => sum + (line.hoursSeconds ?? 0), 0);
}

export function isEvidenceBacked(line: Line): boolean {
  return line.eventIds.length > 0 && line.kind !== "manual";
}

export function reviewSummary(lines: Line[], days: Day[]): ReviewSummary {
  const fromEvidence = lines.filter(isEvidenceBacked).length;
  return {
    lines: lines.length,
    fromEvidence,
    manual: lines.length - fromEvidence,
    hoursSeconds: lines.filter((line) => !line.hoursManual).reduce((sum, line) => sum + (line.hoursSeconds ?? 0), 0),
    blankDays: days
      .filter((day) => day.type === "blank")
      .map((day) => ({ date: day.date, reason: day.blankReason ?? `No recorded activity on ${longDate(day.date)}.` })),
  };
}

export function summaryText(summary: ReviewSummary): string {
  const hours = Math.round((summary.hoursSeconds / 3600) * 10) / 10;
  const parts = [
    `${summary.lines} lines.`,
    `${summary.fromEvidence} from evidence, ${summary.manual} manual.`,
    `${hours} hours from worklogs.`,
  ];
  for (const blank of summary.blankDays) {
    parts.push(`${longDate(blank.date).split(" ")[0]} blank: no recorded activity.`);
  }
  return parts.join(" ");
}

export interface CoverageCell {
  objectiveId: string;
  weekIndex: number;
  state: "signed" | "draft";
}

export function coverage(
  objectives: Objective[],
  weeks: Week[],
  includeDrafts: boolean,
): { cells: CoverageCell[]; evidencedIds: Set<string> } {
  const byCode = new Map(objectives.map((objective) => [objective.code, objective]));
  const cells: CoverageCell[] = [];
  const evidencedIds = new Set<string>();
  const signed = latestSigned(weeks);
  const signedIndexes = new Set(signed.map((week) => week.weekIndex));
  for (const week of signed) {
    for (const code of new Set(week.lines.flatMap((line) => line.objectiveCodes))) {
      const objective = byCode.get(code);
      if (!objective) continue;
      evidencedIds.add(objective.id);
      cells.push({ objectiveId: objective.id, weekIndex: week.weekIndex, state: "signed" });
    }
  }
  if (includeDrafts) {
    for (const week of latestVersions(weeks)) {
      if (signedIndexes.has(week.weekIndex) || isSignedStatus(week)) continue;
      for (const code of new Set(week.lines.flatMap((line) => line.objectiveCodes))) {
        const objective = byCode.get(code);
        if (objective) cells.push({ objectiveId: objective.id, weekIndex: week.weekIndex, state: "draft" });
      }
    }
  }
  return { cells, evidencedIds };
}

export interface DensityFigures {
  evidenceShare: number;
  eventsPerWorkingDay: number;
  hoursSeconds: number;
  workingDays: number;
}

export function density(weeksWithDays: { week: Week; days: Day[] }[]): DensityFigures {
  let lines = 0;
  let backed = 0;
  let events = 0;
  let workingDays = 0;
  let hoursSeconds = 0;
  for (const { week, days } of weeksWithDays) {
    lines += week.lines.length;
    backed += week.lines.filter(isEvidenceBacked).length;
    events += new Set(week.lines.flatMap((line) => line.eventIds)).size;
    workingDays += countableDays(days).length;
    hoursSeconds += sumHours(week.lines);
  }
  return {
    evidenceShare: lines === 0 ? 0 : backed / lines,
    eventsPerWorkingDay: workingDays === 0 ? 0 : events / workingDays,
    hoursSeconds,
    workingDays,
  };
}

export function absenceTotals(daysByWeek: Day[][]): Record<OffDayType | "blank", number> {
  const totals: Record<OffDayType | "blank", number> = { leave: 0, sick: 0, holiday: 0, school: 0, rest: 0, blank: 0 };
  for (const day of daysByWeek.flat()) {
    if (day.type !== "worked") totals[day.type] += 1;
  }
  return totals;
}
