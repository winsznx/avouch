import { addDays, isValidTimeZone, mondayOf, weekCount, weekIndexFor, weekStartFor, zonedDate } from "../core/dates";
import { latestSigned, latestVersions, sumHours } from "../core/metrics";
import { PRACTICE_LABEL, buildPracticeTerm, practicePlacementId } from "../core/practice";
import { tamperOneCharacter } from "../core/signoff";
import { weekLabel } from "../core/status";
import type { Placement, Week } from "../core/types";
import type { HomeView, PlacementSummary, SettingsInput, StartPlacementInput, ThisWeekAction, ViewerContext, WeekCell } from "../shared/api";
import { confluenceAvailable } from "../integrations/confluence";
import { teamMates } from "../integrations/graph";
import {
  createIssueAsApp,
  createPracticeIssuesAsUser,
  deleteLabelledIssuesAsUser,
  displayNameOf,
  isSiteAdmin,
  myself,
} from "../integrations/jira";
import * as store from "../storage/repos";
import {
  type Caller,
  UserError,
  daysOf,
  getTemplate,
  loadPlacement,
  nowIso,
  placementFor,
  requireDate,
  rolesOn,
  summarise,
  weekFor,
  weeksOf,
} from "./context";
import { blankWeek, buildWeek, refreshWeek, weekView } from "./week";
import type { WeekView } from "../shared/api";

const UNASSIGNED = "unassigned";

export async function getViewer(caller: Caller): Promise<ViewerContext> {
  const [me, admin, confluence, asTrainee, asSupervisor, asCoordinator, roles] = await Promise.all([
    myself(),
    isSiteAdmin().catch(() => false),
    confluenceAvailable(),
    store.placements.listBy("traineeAccountId", caller.accountId),
    store.placements.listBy("supervisorAccountId", caller.accountId),
    store.placements.listBy("coordinatorAccountId", caller.accountId),
    store.siteRoles.get("site"),
  ]);
  const practiceId = practicePlacementId(caller.accountId);
  return {
    accountId: caller.accountId,
    displayName: me.displayName,
    timeZone: me.timeZone,
    isSiteAdmin: admin,
    isCoordinator: asCoordinator.length > 0 || (roles?.coordinators.includes(caller.accountId) ?? false),
    traineeOf: asTrainee.map((row) => summarise(row.doc)),
    supervisorOf: asSupervisor.map((row) => summarise(row.doc)),
    coordinatorOf: asCoordinator.map((row) => summarise(row.doc)),
    practicePlacementId: asSupervisor.some((row) => row.id === practiceId) ? practiceId : null,
    confluenceAvailable: confluence,
  };
}

export async function suggestSupervisor(caller: Caller): Promise<{ accountId: string; displayName: string } | null> {
  try {
    const mates = await teamMates(caller.accountId);
    const first = mates?.memberAccountIds[0];
    if (!first) return null;
    return { accountId: first, displayName: await displayNameOf(first) };
  } catch (error) {
    console.warn("Team suggestion unavailable", error);
    return null;
  }
}

function validWorkingDays(value: unknown): number[] {
  const days = Array.isArray(value) ? value.filter((day): day is number => Number.isInteger(day) && day >= 1 && day <= 7) : [];
  if (days.length === 0) throw new UserError("Pick at least one working day.");
  return [...new Set(days)].sort();
}

function validTimeZone(value: unknown): string {
  if (typeof value !== "string" || !isValidTimeZone(value)) throw new UserError("Pick a time zone.");
  return value;
}

function keyOrNull(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9~_-]{1,64}$/.test(value) ? value : null;
}

export async function startPlacement(caller: Caller, input: StartPlacementInput): Promise<PlacementSummary> {
  const traineeId = input.traineeAccountId || caller.accountId;
  const supervisorId = typeof input.supervisorAccountId === "string" ? input.supervisorAccountId : "";
  if (!supervisorId) throw new UserError("Pick a workplace supervisor.");
  if (supervisorId === traineeId) throw new UserError("A trainee can't sign their own weeks. Pick another supervisor.");
  const coordinatorId = input.coordinatorAccountId || null;
  if (![traineeId, supervisorId, coordinatorId].includes(caller.accountId)) {
    throw new UserError("You need to be the trainee, the supervisor or the coordinator on this placement.");
  }
  const startDate = requireDate(input.startDate, "The start");
  const endDate = requireDate(input.endDate, "The end");
  if (endDate < startDate) throw new UserError("The end date is before the start date.");
  if (weekCount(startDate, endDate) > 104) throw new UserError("A placement can run for at most two years.");
  const template = await getTemplate(typeof input.templateId === "string" ? input.templateId : "siwes");
  const [traineeName, supervisorName, coordinatorName] = await Promise.all([
    displayNameOf(traineeId),
    displayNameOf(supervisorId),
    coordinatorId ? displayNameOf(coordinatorId) : Promise.resolve(null),
  ]);
  const placement: Placement = {
    id: store.newId("pl"),
    practice: false,
    traineeAccountId: traineeId,
    traineeName,
    supervisorAccountId: supervisorId,
    supervisorName,
    coordinatorAccountId: coordinatorId,
    coordinatorName,
    templateId: template.id,
    startDate,
    endDate,
    workingDays: validWorkingDays(input.workingDays),
    timeZone: validTimeZone(input.timeZone),
    jiraProjectKey: keyOrNull(input.jiraProjectKey),
    confluenceSpaceKey: keyOrNull(input.confluenceSpaceKey),
    confluenceParentPageId: null,
    placementIssueKey: null,
    department: typeof input.department === "string" ? input.department.trim().slice(0, 120) : "",
    trainingYear: typeof input.trainingYear === "string" ? input.trainingYear.trim().slice(0, 60) : "",
    holidays: [],
    schoolWeekdays: [],
    submissionWindowDays: 14,
    amendmentWindowDays: 7,
    nudgeHour: 16,
    reminderGapHours: 48,
    chainHead: null,
    createdAt: nowIso(),
  };
  if (placement.jiraProjectKey) {
    try {
      placement.placementIssueKey = await createIssueAsApp(
        placement.jiraProjectKey,
        `Avouch placement: ${traineeName}`,
        `Avouch posts weekly logbook nudges for ${traineeName} here.`,
        traineeId,
        ["avouch-placement"],
      );
    } catch (error) {
      console.error("Placement work item failed", error);
    }
  }
  await store.placements.put(placement.id, placement);
  return summarise(placement);
}

function cellsFor(placement: Placement, weeks: Week[], today: string): WeekCell[] {
  const latest = new Map(latestVersions(weeks).map((week) => [week.weekIndex, week]));
  const count = weekCount(placement.startDate, placement.endDate);
  return Array.from({ length: count }, (_, i) => {
    const weekIndex = i + 1;
    const weekStart = weekStartFor(placement.startDate, weekIndex);
    const weekEnd = addDays(weekStart, 6);
    const week = latest.get(weekIndex) ?? null;
    return {
      weekIndex,
      weekStart,
      weekEnd,
      weekId: week?.id ?? null,
      label: weekLabel(week, weekStart, weekEnd, today, placement, week ? daysOf(week, placement) : null),
    };
  });
}

export async function termStrip(placement: Placement): Promise<{ strip: WeekCell[]; weeks: Week[] }> {
  const weeks = await weeksOf(placement.id);
  return { strip: cellsFor(placement, weeks, zonedDate(Date.now(), placement.timeZone)), weeks };
}

function actionFor(cell: WeekCell): ThisWeekAction {
  switch (cell.label) {
    case "Not started":
    case "Late":
      return cell.weekId ? "continue" : "build";
    case "Draft":
    case "Leave":
      return "continue";
    case "Returned":
      return "fix";
    case "Signed":
    case "Locked":
      return "view";
    case "Submitted":
      return "waiting";
    case "Missing":
      return cell.weekId ? "closed" : "build";
    case "Upcoming":
      return "none";
  }
}

export async function getHome(caller: Caller, placementId: string | null): Promise<HomeView> {
  const mine = (await store.placements.listBy("traineeAccountId", caller.accountId)).map((row) => row.doc);
  const placement = mine.find((candidate) => candidate.id === placementId) ?? mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const empty: HomeView = {
    placement: null,
    thisWeek: null,
    strip: [],
    counters: { weeksSigned: 0, weeksWaiting: 0, hoursSeconds: 0, objectivesEvidenced: 0, objectivesTotal: 0 },
    ended: false,
    hasSigned: false,
  };
  if (!placement) return empty;
  const today = zonedDate(Date.now(), placement.timeZone);
  const { strip, weeks } = await termStrip(placement);
  const ended = today > placement.endDate;
  const currentIndex = Math.min(Math.max(weekIndexFor(placement.startDate, today), 1), strip.length);
  const current = strip[currentIndex - 1];
  const signed = latestSigned(weeks);
  const objectives = (await store.objectives.listBy("placementId", placement.id)).map((row) => row.doc).filter((o) => !o.retired);
  const evidencedCodes = new Set(signed.flatMap((week) => week.lines.flatMap((line) => line.objectiveCodes)));
  return {
    placement: summarise(placement),
    thisWeek: current && today >= placement.startDate ? { ...current, action: actionFor(current) } : null,
    strip,
    counters: {
      weeksSigned: signed.length,
      weeksWaiting: latestVersions(weeks).filter((week) => week.status === "submitted").length,
      hoursSeconds: signed.reduce((sum, week) => sum + sumHours(week.lines), 0),
      objectivesEvidenced: objectives.filter((objective) => evidencedCodes.has(objective.code)).length,
      objectivesTotal: objectives.length,
    },
    ended,
    hasSigned: signed.length > 0,
  };
}

export async function loadPractice(caller: Caller): Promise<{ placementId: string; weekId: string }> {
  const id = practicePlacementId(caller.accountId);
  const existing = await store.placements.get(id);
  const weekFive = (weeks: Week[]): string => weeks.find((week) => week.weekIndex === 5)?.id ?? weeks[0]?.id ?? "";
  if (existing) return { placementId: id, weekId: weekFive(await weeksOf(id)) };
  const me = await myself();
  const term = buildPracticeTerm(
    { accountId: caller.accountId, displayName: me.displayName || "Supervisor", timeZone: isValidTimeZone(me.timeZone) ? me.timeZone : "UTC" },
    nowIso(),
    () => store.newId("wk"),
  );
  const written: (() => Promise<void>)[] = [];
  try {
    for (const objective of term.objectives) {
      await store.objectives.put(objective.id, objective);
      written.push(() => store.objectives.remove(objective.id));
    }
    for (const week of term.weeks) {
      await store.weeks.put(week.id, week);
      written.push(() => store.weeks.remove(week.id));
      if (week.code) {
        const code = week.code;
        await store.codes.put(code, { weekId: week.id, placementId: id });
        written.push(() => store.codes.remove(code));
      }
    }
    await store.placements.put(id, term.placement);
  } catch (error) {
    console.error("Practice load failed, rolling back", error);
    for (const undo of written.reverse()) await undo().catch((undoError: unknown) => console.error("Rollback step failed", undoError));
    throw new UserError("Couldn't load the practice term. Nothing was kept. Try again.");
  }
  return { placementId: id, weekId: weekFive(term.weeks) };
}

async function removePlacementRows(placementId: string): Promise<number> {
  let removed = 0;
  const weekRows = await store.weeks.listBy("placementId", placementId);
  for (const { id } of weekRows) {
    for (const proposal of await store.proposals.listBy("weekId", id)) {
      await store.proposals.remove(proposal.id);
      removed += 1;
    }
    await store.weeks.remove(id);
    await store.weeks.remove(`${id}:backup`);
    removed += 1;
  }
  for (const repo of [store.objectives, store.visits, store.codes, store.reports] as const) {
    for (const row of await repo.listBy("placementId", placementId)) {
      await repo.remove(row.id);
      removed += 1;
    }
  }
  await store.placements.remove(placementId);
  return removed + 1;
}

export async function removePractice(caller: Caller, deleteIssues: boolean): Promise<{ removedRows: number; removedIssues: number }> {
  const id = practicePlacementId(caller.accountId);
  const removedRows = (await store.placements.get(id)) ? await removePlacementRows(id) : 0;
  let removedIssues = 0;
  if (deleteIssues) {
    removedIssues = await deleteLabelledIssuesAsUser(PRACTICE_LABEL).catch((error: unknown) => {
      console.error("Practice issue removal failed", error);
      return 0;
    });
  }
  return { removedRows, removedIssues };
}

export async function buildOwnWeek(caller: Caller): Promise<{ weekId: string }> {
  const me = await myself();
  const timeZone = isValidTimeZone(me.timeZone) ? me.timeZone : "UTC";
  const today = zonedDate(Date.now(), timeZone);
  const mine = (await store.placements.listBy("traineeAccountId", caller.accountId))
    .map((row) => row.doc)
    .find((placement) => !placement.practice && placement.startDate <= today && placement.endDate >= today);
  let placement = mine;
  if (!placement) {
    const start = mondayOf(today);
    placement = {
      id: store.newId("pl"),
      practice: false,
      traineeAccountId: caller.accountId,
      traineeName: me.displayName,
      supervisorAccountId: UNASSIGNED,
      supervisorName: "No supervisor yet",
      coordinatorAccountId: null,
      coordinatorName: null,
      templateId: "siwes",
      startDate: start,
      endDate: addDays(start, 7 * 12 - 3),
      workingDays: [1, 2, 3, 4, 5],
      timeZone,
      jiraProjectKey: null,
      confluenceSpaceKey: null,
      confluenceParentPageId: null,
      placementIssueKey: null,
      department: "",
      trainingYear: "",
      holidays: [],
      schoolWeekdays: [],
      submissionWindowDays: 14,
      amendmentWindowDays: 7,
      nudgeHour: 16,
      reminderGapHours: 48,
      chainHead: null,
      createdAt: nowIso(),
    };
    await store.placements.put(placement.id, placement);
  }
  return buildWeek(caller, placement.id, weekIndexFor(placement.startDate, today));
}

export async function createPracticeItems(caller: Caller, weekIdValue: string, projectKey: unknown): Promise<WeekView> {
  const { placement } = await weekFor(caller, weekIdValue, ["trainee"]);
  const key = keyOrNull(projectKey);
  if (!key) throw new UserError("Pick a Jira project.");
  if (placement.practice) throw new UserError("Practice items go on a real week.");
  await createPracticeIssuesAsUser(key, caller.accountId, PRACTICE_LABEL);
  return refreshWeek(caller, weekIdValue);
}

type Settings = PlacementSummary & SettingsInput;

function settingsOf(placement: Placement): Settings {
  return {
    ...summarise(placement),
    placementId: placement.id,
    holidays: placement.holidays,
    schoolWeekdays: placement.schoolWeekdays,
    submissionWindowDays: placement.submissionWindowDays,
    amendmentWindowDays: placement.amendmentWindowDays,
    nudgeHour: placement.nudgeHour,
    reminderGapHours: placement.reminderGapHours,
  };
}

export async function getSettings(caller: Caller, placementId: string): Promise<Settings> {
  const { placement } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  return settingsOf(placement);
}

function boundedInt(value: unknown, min: number, max: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new UserError(`${label} must be between ${min} and ${max}.`);
  }
  return value;
}

export async function saveSettings(caller: Caller, input: SettingsInput): Promise<Settings> {
  const { placement, role } = await placementFor(caller, input.placementId, ["trainee", "supervisor", "coordinator"]);
  const startDate = requireDate(input.startDate, "The start");
  const endDate = requireDate(input.endDate, "The end");
  if (endDate < startDate) throw new UserError("The end date is before the start date.");
  const supervisorId = typeof input.supervisorAccountId === "string" && input.supervisorAccountId ? input.supervisorAccountId : placement.supervisorAccountId;
  if (supervisorId === placement.traineeAccountId) throw new UserError("A trainee can't sign their own weeks. Pick another supervisor.");
  if (role === "trainee" && supervisorId !== placement.supervisorAccountId && placement.supervisorAccountId !== UNASSIGNED) {
    throw new UserError("Only the supervisor or coordinator can change the supervisor.");
  }
  const coordinatorId = input.coordinatorAccountId || null;
  const holidays = Array.isArray(input.holidays)
    ? input.holidays
        .filter((holiday) => typeof holiday.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(holiday.date))
        .map((holiday) => ({ date: holiday.date, name: typeof holiday.name === "string" ? holiday.name.slice(0, 80) : "Holiday" }))
        .slice(0, 100)
    : [];
  const template = await getTemplate(typeof input.templateId === "string" ? input.templateId : placement.templateId);
  const next: Placement = {
    ...placement,
    startDate,
    endDate,
    timeZone: validTimeZone(input.timeZone),
    workingDays: validWorkingDays(input.workingDays),
    holidays,
    schoolWeekdays: Array.isArray(input.schoolWeekdays) ? input.schoolWeekdays.filter((day) => Number.isInteger(day) && day >= 1 && day <= 7) : [],
    templateId: template.id,
    jiraProjectKey: keyOrNull(input.jiraProjectKey),
    confluenceSpaceKey: keyOrNull(input.confluenceSpaceKey),
    submissionWindowDays: boundedInt(input.submissionWindowDays, 1, 60, "The submission window"),
    amendmentWindowDays: boundedInt(input.amendmentWindowDays, 0, 60, "The amendment window"),
    nudgeHour: boundedInt(input.nudgeHour, 0, 23, "The nudge hour"),
    reminderGapHours: boundedInt(input.reminderGapHours, 6, 336, "The reminder gap"),
    supervisorAccountId: supervisorId,
    supervisorName: supervisorId === placement.supervisorAccountId ? placement.supervisorName : await displayNameOf(supervisorId),
    coordinatorAccountId: coordinatorId,
    coordinatorName:
      coordinatorId === placement.coordinatorAccountId ? placement.coordinatorName : coordinatorId ? await displayNameOf(coordinatorId) : null,
  };
  await store.placements.put(next.id, next);
  return settingsOf(next);
}

export async function deletePlacement(caller: Caller, placementId: string, confirmName: unknown): Promise<{ ok: true }> {
  const { placement } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  if (typeof confirmName !== "string" || confirmName.trim() !== placement.traineeName) {
    throw new UserError(`Type ${placement.traineeName} to confirm.`);
  }
  await removePlacementRows(placement.id);
  return { ok: true };
}

export async function exportLogbook(caller: Caller, placementId: string): Promise<{ json: string }> {
  const { placement, role } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  const weeks = await weeksOf(placement.id);
  const visible = role === "trainee" ? weeks : weeks.filter((week) => week.submittedAt !== null || week.signedAt !== null);
  const [objectiveRows, visitRows] = await Promise.all([
    store.objectives.listBy("placementId", placement.id),
    store.visits.listBy("placementId", placement.id),
  ]);
  return {
    json: JSON.stringify(
      {
        exportedAt: nowIso(),
        placement,
        weeks: visible,
        objectives: objectiveRows.map((row) => row.doc),
        visits: visitRows.map((row) => row.doc),
      },
      null,
      2,
    ),
  };
}

export async function integrityDrill(caller: Caller, placementId: string, restore: boolean): Promise<{ weekId: string; code: string; tampered: boolean }> {
  const { placement } = await placementFor(caller, placementId, ["supervisor", "coordinator"]);
  if (!placement.practice) throw new UserError("The integrity drill runs on practice data only.");
  const target = (await weeksOf(placement.id)).find((week) => week.weekIndex === 5 && week.code);
  if (!target?.code) throw new UserError("Load the practice term first.");
  const backupId = `${target.id}:backup`;
  const backup = await store.weeks.get(backupId);
  if (restore) {
    if (backup) {
      await store.weeks.put(target.id, { ...backup, placementId: placement.id });
      await store.weeks.remove(backupId);
    }
    return { weekId: target.id, code: target.code, tampered: false };
  }
  if (!backup) await store.weeks.put(backupId, { ...target, placementId: `drill-backup:${placement.id}` });
  await store.weeks.put(target.id, tamperOneCharacter(backup ? { ...backup, placementId: placement.id } : target));
  return { weekId: target.id, code: target.code, tampered: true };
}

export function hasRole(placement: Placement, accountId: string): boolean {
  return rolesOn(placement, accountId).length > 0;
}

