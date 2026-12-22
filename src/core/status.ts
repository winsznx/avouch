import { addDays } from "./dates";
import { isOffDay } from "./days";
import type { Day, Placement, Role, Week, WeekStatus } from "./types";
import type { WeekLabel } from "../shared/api";

export type WeekAction =
  | "edit"
  | "submit"
  | "withdraw"
  | "sign"
  | "return"
  | "amend"
  | "lock"
  | "close"
  | "reopen";

const ALLOWED: Record<WeekStatus, Partial<Record<WeekAction, Role | "system">>> = {
  draft: { edit: "trainee", submit: "trainee", close: "system" },
  returned: { edit: "trainee", submit: "trainee", close: "system" },
  submitted: { withdraw: "trainee", sign: "supervisor", return: "supervisor" },
  signed: { amend: "trainee", lock: "system" },
  locked: {},
  closed: { reopen: "supervisor" },
};

export const ACTION_REFUSALS: Record<WeekAction, string> = {
  edit: "This week can't be edited now.",
  submit: "This week can't be submitted now.",
  withdraw: "This week can't be withdrawn now.",
  sign: "This week isn't waiting for a signature.",
  return: "This week isn't waiting for a signature.",
  amend: "Only a signed week can be amended.",
  lock: "Only a signed week can be locked.",
  close: "Only an unsubmitted week can be closed.",
  reopen: "Only a closed week can be reopened.",
};

export function allowedActor(status: WeekStatus, action: WeekAction): Role | "system" | null {
  return ALLOWED[status][action] ?? null;
}

export function assertAction(week: Pick<Week, "status">, action: WeekAction, actor: Role | "system"): void {
  if (allowedActor(week.status, action) !== actor) throw new Error(ACTION_REFUSALS[action]);
}

export function isEditable(status: WeekStatus): boolean {
  return status === "draft" || status === "returned";
}

export function submissionDeadline(weekEnd: string, placement: Pick<Placement, "submissionWindowDays">): string {
  return addDays(weekEnd, placement.submissionWindowDays);
}

export function amendmentDeadline(signedAt: string, placement: Pick<Placement, "amendmentWindowDays">): string {
  return new Date(Date.parse(signedAt) + placement.amendmentWindowDays * 86_400_000).toISOString();
}

export function weekLabel(
  week: Pick<Week, "status"> | null,
  weekStart: string,
  weekEnd: string,
  today: string,
  placement: Pick<Placement, "submissionWindowDays">,
  days: Day[] | null,
): WeekLabel {
  if (!week) {
    if (weekStart > today) return "Upcoming";
    if (submissionDeadline(weekEnd, placement) < today) return "Missing";
    if (weekEnd < today) return "Late";
    return "Not started";
  }
  switch (week.status) {
    case "closed":
      return "Missing";
    case "submitted":
      return "Submitted";
    case "signed":
      return "Signed";
    case "locked":
      return "Locked";
    case "returned":
      return "Returned";
    case "draft":
      if (days && days.length > 0 && days.every((day) => isOffDay(day.type) && day.type !== "rest")) return "Leave";
      return weekEnd < today ? "Late" : "Draft";
  }
}
