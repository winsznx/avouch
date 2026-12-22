import { addDays, isoWeekday, weekIndexFor, weekStartFor, zonedParts } from "./dates";
import { amendmentDeadline, submissionDeadline } from "./status";
import type { Placement, Week } from "./types";

export type SweepJob =
  | { kind: "nudge"; marker: string; placementId: string; weekIndex: number }
  | { kind: "remind"; marker: string; placementId: string; weekId: string; round: number }
  | { kind: "lock"; marker: string; placementId: string; weekId: string }
  | { kind: "close"; marker: string; placementId: string; weekId: string | null; weekIndex: number };

export interface SweepInput {
  placement: Placement;
  weeks: Week[];
  reportAttested: boolean;
  now: string;
}

function lastWorkingDay(weekStart: string, workingDays: number[]): string | null {
  for (let i = 6; i >= 0; i -= 1) {
    const date = addDays(weekStart, i);
    if (workingDays.includes(isoWeekday(date))) return date;
  }
  return null;
}

export function planSweep({ placement, weeks, reportAttested, now }: SweepInput): SweepJob[] {
  if (placement.practice) return [];
  const jobs: SweepJob[] = [];
  const local = zonedParts(now, placement.timeZone);
  const today = local.date;
  const latest = new Map<number, Week>();
  for (const week of weeks) {
    const current = latest.get(week.weekIndex);
    if (!current || week.version > current.version) latest.set(week.weekIndex, week);
  }

  if (today >= placement.startDate && today <= placement.endDate) {
    const weekIndex = weekIndexFor(placement.startDate, today);
    const lastDay = lastWorkingDay(weekStartFor(placement.startDate, weekIndex), placement.workingDays);
    const week = latest.get(weekIndex);
    const unsubmitted = !week || week.status === "draft" || week.status === "returned";
    if (lastDay === today && local.hour >= placement.nudgeHour && unsubmitted) {
      jobs.push({ kind: "nudge", marker: `nudge:${placement.id}:${weekIndex}`, placementId: placement.id, weekIndex });
    }
  }

  for (const week of latest.values()) {
    if (week.status === "submitted" && week.submittedAt) {
      const waitedHours = (Date.parse(now) - Date.parse(week.submittedAt)) / 3_600_000;
      const round = Math.floor(waitedHours / placement.reminderGapHours);
      if (round >= 1) {
        jobs.push({
          kind: "remind",
          marker: `remind:${week.id}:${round}`,
          placementId: placement.id,
          weekId: week.id,
          round,
        });
      }
    }
    if (week.status === "signed" && week.signedAt) {
      if (reportAttested || amendmentDeadline(week.signedAt, placement) <= now) {
        jobs.push({ kind: "lock", marker: `lock:${week.id}`, placementId: placement.id, weekId: week.id });
      }
    }
    if ((week.status === "draft" || week.status === "returned") && submissionDeadline(week.weekEnd, placement) < today) {
      jobs.push({
        kind: "close",
        marker: `close:${week.id}`,
        placementId: placement.id,
        weekId: week.id,
        weekIndex: week.weekIndex,
      });
    }
  }
  return jobs;
}

export interface MarkerStore {
  claim(marker: string): Promise<boolean>;
}

export async function runSweep(
  jobs: SweepJob[],
  markers: MarkerStore,
  execute: (job: SweepJob) => Promise<void>,
): Promise<{ ran: string[]; skipped: string[]; failed: string[] }> {
  const ran: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  for (const job of jobs) {
    if (!(await markers.claim(job.marker))) {
      skipped.push(job.marker);
      continue;
    }
    try {
      await execute(job);
      ran.push(job.marker);
    } catch (error) {
      console.error(`Sweep job ${job.marker} failed`, error);
      failed.push(job.marker);
    }
  }
  return { ran, skipped, failed };
}
