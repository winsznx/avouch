import { coverage, density, latestSigned, latestVersions } from "../core/metrics";
import type { Objective, Placement, VisitRecord } from "../core/types";
import type { CohortRow, CoverageView, PrintableWeek, TermView } from "../shared/api";
import * as store from "../storage/repos";
import { type Caller, UserError, daysOf, getTemplate, nowIso, optionalText, placementFor, requireDate, requireText, summarise, weeksOf } from "./context";
import { termStrip } from "./placement";
import { printable, verifyBaseUrl } from "./review";

async function cohortPlacements(caller: Caller): Promise<Placement[]> {
  const [asCoordinator, asSupervisor] = await Promise.all([
    store.placements.listBy("coordinatorAccountId", caller.accountId),
    store.placements.listBy("supervisorAccountId", caller.accountId),
  ]);
  const byId = new Map<string, Placement>();
  for (const row of [...asCoordinator, ...asSupervisor]) byId.set(row.id, row.doc);
  return [...byId.values()];
}

async function objectivesOf(placementId: string): Promise<Objective[]> {
  return (await store.objectives.listBy("placementId", placementId))
    .map((row) => row.doc)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

export async function cohortRow(placement: Placement): Promise<CohortRow> {
  const { strip, weeks } = await termStrip(placement);
  const signed = latestSigned(weeks);
  const figures = density(signed.map((week) => ({ week, days: daysOf(week, placement) })));
  const objectives = (await objectivesOf(placement.id)).filter((objective) => !objective.retired);
  const { evidencedIds } = coverage(objectives, weeks, false);
  return {
    placementId: placement.id,
    practice: placement.practice,
    traineeName: placement.traineeName,
    supervisorName: placement.supervisorName,
    weeksSigned: signed.length,
    late: strip.filter((cell) => cell.label === "Late").length,
    missing: strip.filter((cell) => cell.label === "Missing").length,
    waiting: latestVersions(weeks).filter((week) => week.status === "submitted").length,
    evidenceShare: figures.evidenceShare,
    eventsPerWorkingDay: figures.eventsPerWorkingDay,
    hoursSeconds: figures.hoursSeconds,
    objectivesEvidenced: evidencedIds.size,
    objectivesTotal: objectives.length,
    lastSigned: signed.map((week) => week.signedAt ?? "").sort().at(-1) ?? null,
    codes: signed.map((week) => week.code ?? "").filter((code) => code !== ""),
  };
}

export async function getCohort(caller: Caller): Promise<CohortRow[]> {
  const rows: CohortRow[] = [];
  for (const placement of await cohortPlacements(caller)) {
    try {
      rows.push(await cohortRow(placement));
    } catch (error) {
      console.error(`Cohort row failed for ${placement.id}`, error);
    }
  }
  return rows.sort((a, b) => a.traineeName.localeCompare(b.traineeName));
}

export async function getTerm(caller: Caller, placementId: string): Promise<TermView> {
  const { placement } = await placementFor(caller, placementId, ["supervisor", "coordinator", "trainee"]);
  const { strip } = await termStrip(placement);
  const visits = (await store.visits.listBy("placementId", placement.id)).map((row) => row.doc).sort((a, b) => b.date.localeCompare(a.date));
  return { placement: summarise(placement), strip, visits };
}

export async function addVisit(caller: Caller, placementId: string, date: unknown, comment: unknown, assessment: unknown): Promise<TermView> {
  const { placement } = await placementFor(caller, placementId, ["coordinator"]);
  const visit: VisitRecord = {
    id: store.newId("visit"),
    placementId: placement.id,
    date: requireDate(date, "The visit"),
    comment: requireText(comment, "Add a comment for the visit."),
    assessment: optionalText(assessment, 500),
    visitorAccountId: caller.accountId,
    visitorName: placement.coordinatorName ?? "Coordinator",
    createdAt: nowIso(),
  };
  await store.visits.put(visit.id, visit);
  return getTerm(caller, placementId);
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function exportCsv(caller: Caller): Promise<{ csv: string; missingTrainees: number }> {
  const rows = await getCohort(caller);
  const header = [
    "Trainee",
    "Supervisor",
    "Weeks signed",
    "Late",
    "Missing",
    "Waiting",
    "Evidence share",
    "Events per working day",
    "Hours",
    "Objectives evidenced",
    "Objectives total",
    "Last signed",
    "Verification codes",
    "Practice",
  ];
  const lines = rows.map((row) =>
    [
      row.traineeName,
      row.supervisorName,
      row.weeksSigned,
      row.late,
      row.missing,
      row.waiting,
      `${Math.round(row.evidenceShare * 100)}%`,
      Math.round(row.eventsPerWorkingDay * 10) / 10,
      Math.round((row.hoursSeconds / 3600) * 10) / 10,
      row.objectivesEvidenced,
      row.objectivesTotal,
      row.lastSigned,
      row.codes.join(" "),
      row.practice ? "yes" : "no",
    ]
      .map(csvCell)
      .join(","),
  );
  return { csv: [header.join(","), ...lines].join("\n"), missingTrainees: rows.filter((row) => row.missing > 0).length };
}

export async function getPrintableWeeks(caller: Caller, placementId: string, signedOnly: boolean): Promise<PrintableWeek[]> {
  const { placement, role } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  const weeks = signedOnly || role !== "trainee" ? latestSigned(await weeksOf(placement.id)) : latestVersions(await weeksOf(placement.id));
  const url = await verifyBaseUrl();
  return Promise.all(weeks.map((week) => printable(week, placement, week.code ? url : null)));
}

export async function getCoverage(caller: Caller, placementId: string): Promise<CoverageView> {
  const { placement, role } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  const [objectives, weeks, template] = await Promise.all([objectivesOf(placement.id), weeksOf(placement.id), getTemplate(placement.templateId)]);
  const { cells, evidencedIds } = coverage(objectives, weeks, role === "trainee");
  const { strip } = await termStrip(placement);
  const active = objectives.filter((objective) => !objective.retired);
  return {
    placement: summarise(placement),
    objectiveLabel: template.objectiveLabel,
    objectives,
    weeks: strip.map((cell) => ({ weekIndex: cell.weekIndex, weekId: cell.weekId })),
    cells,
    evidenced: active.filter((objective) => evidencedIds.has(objective.id)).length,
    total: active.length,
    canEdit: role !== "trainee",
  };
}

export async function saveObjectives(
  caller: Caller,
  placementId: string,
  input: { id: string | null; code: string; title: string; description: string }[],
): Promise<CoverageView> {
  const { placement, role } = await placementFor(caller, placementId, ["supervisor", "coordinator"]);
  if (role === "trainee") throw new UserError("Your supervisor or institution adds objectives.");
  if (!Array.isArray(input) || input.length > 200) throw new UserError("Up to 200 objectives per placement.");
  const existing = await objectivesOf(placement.id);
  const seen = new Set<string>();
  const keep = new Set<string>();
  for (const entry of input) {
    const code = requireText(entry.code, "Each objective needs a code.", 40);
    if (seen.has(code)) throw new UserError(`The code ${code} is used twice.`);
    seen.add(code);
    const current = existing.find((objective) => objective.id === entry.id) ?? existing.find((objective) => objective.code === code);
    const objective: Objective = {
      id: current?.id ?? store.newId("obj"),
      placementId: placement.id,
      code,
      title: requireText(entry.title, "Each objective needs a title.", 200),
      description: optionalText(entry.description, 1000),
      retired: false,
    };
    keep.add(objective.id);
    await store.objectives.put(objective.id, objective);
  }
  for (const objective of existing) {
    if (!keep.has(objective.id) && !objective.retired) await store.objectives.put(objective.id, { ...objective, retired: true });
  }
  return getCoverage(caller, placementId);
}
