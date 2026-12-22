import { canonicalJson, sha256Hex } from "../core/hash";
import { absenceTotals, coverage, latestSigned, latestVersions, sumHours } from "../core/metrics";
import type { Placement, Report } from "../core/types";
import type { ReportView } from "../shared/api";
import * as store from "../storage/repos";
import { type Caller, UserError, daysOf, nowIso, optionalText, placementFor, requireText, summarise, weeksOf } from "./context";

function blankReport(placementId: string): Report {
  return {
    id: placementId,
    placementId,
    status: "draft",
    summary: "",
    skills: "",
    tools: "",
    returnComment: null,
    attestedAt: null,
    attestedBy: null,
    fingerprint: null,
    chainHead: null,
    updatedAt: nowIso(),
  };
}

async function reportView(placement: Placement, report: Report, viewerRole: ReportView["viewerRole"]): Promise<ReportView> {
  const weeks = await weeksOf(placement.id);
  const signed = latestSigned(weeks);
  const all = latestVersions(weeks);
  const objectives = (await store.objectives.listBy("placementId", placement.id)).map((row) => row.doc);
  const { evidencedIds } = coverage(objectives, weeks, false);
  const visits = (await store.visits.listBy("placementId", placement.id)).map((row) => row.doc);
  const projects = new Set<string>();
  const spaces = new Set<string>();
  for (const week of signed) {
    for (const line of week.lines) {
      for (const ref of line.evidence) {
        if (ref.source === "jira") projects.add(ref.title.split("-")[0] ?? "");
        const space = /\/spaces\/([^/]+)\//.exec(ref.url)?.[1];
        if (space) spaces.add(space);
      }
    }
  }
  return {
    placement: summarise(placement),
    report,
    signedWeeks: signed.length,
    unsignedWeeks: all.length - signed.length,
    digest: signed.map((week) => ({
      weekIndex: week.weekIndex,
      weekStart: week.weekStart,
      weekEnd: week.weekEnd,
      lines: week.lines.map((line) => line.text),
    })),
    projects: [...projects].filter((key) => key !== "").sort(),
    spaces: [...spaces].sort(),
    coverage: objectives.map((objective) => ({
      code: objective.code,
      title: objective.title,
      evidenced: evidencedIds.has(objective.id),
      retired: objective.retired,
    })),
    hoursSeconds: signed.reduce((sum, week) => sum + sumHours(week.lines), 0),
    absence: absenceTotals(signed.map((week) => daysOf(week, placement))),
    visits,
    chainHead: placement.chainHead,
    viewerRole,
  };
}

export async function getReport(caller: Caller, placementId: string): Promise<ReportView> {
  const { placement, role } = await placementFor(caller, placementId, ["trainee", "supervisor", "coordinator"]);
  return reportView(placement, (await store.reports.get(placement.id)) ?? blankReport(placement.id), role);
}

export async function saveReport(caller: Caller, placementId: string, summary: unknown, skills: unknown, tools: unknown): Promise<ReportView> {
  const { placement } = await placementFor(caller, placementId, ["trainee"]);
  const current = (await store.reports.get(placement.id)) ?? blankReport(placement.id);
  if (current.status === "submitted" || current.status === "attested") throw new UserError("This report is with your supervisor.");
  const next: Report = {
    ...current,
    summary: optionalText(summary, 5000),
    skills: optionalText(skills, 3000),
    tools: optionalText(tools, 2000),
    status: "draft",
    updatedAt: nowIso(),
  };
  await store.reports.put(next.id, next);
  return reportView(placement, next, "trainee");
}

export async function submitReport(caller: Caller, placementId: string): Promise<ReportView> {
  const { placement } = await placementFor(caller, placementId, ["trainee"]);
  const current = (await store.reports.get(placement.id)) ?? blankReport(placement.id);
  if (current.status === "attested") throw new UserError("This report is already attested.");
  if (latestSigned(await weeksOf(placement.id)).length === 0) throw new UserError("A report needs at least one signed week.");
  const next: Report = { ...current, status: "submitted", updatedAt: nowIso() };
  await store.reports.put(next.id, next);
  return reportView(placement, next, "trainee");
}

export async function attestReport(caller: Caller, placementId: string): Promise<ReportView> {
  const { placement } = await placementFor(caller, placementId, ["supervisor"]);
  if (placement.traineeAccountId === caller.accountId) throw new UserError("You can't attest your own report.");
  const current = (await store.reports.get(placement.id)) ?? blankReport(placement.id);
  if (current.status !== "submitted") throw new UserError("This report isn't waiting for attestation.");
  const view = await reportView(placement, current, "supervisor");
  const attestedAt = nowIso();
  const fingerprint = sha256Hex(
    canonicalJson({
      placementId: placement.id,
      summary: current.summary,
      skills: current.skills,
      tools: current.tools,
      digest: view.digest,
      chainHead: placement.chainHead,
      attestedBy: caller.accountId,
      attestedAt,
    }),
  );
  const next: Report = {
    ...current,
    status: "attested",
    attestedAt,
    attestedBy: placement.supervisorName,
    fingerprint,
    chainHead: placement.chainHead,
    returnComment: null,
    updatedAt: attestedAt,
  };
  await store.reports.put(next.id, next);
  return reportView(placement, next, "supervisor");
}

export async function returnReport(caller: Caller, placementId: string, comment: unknown): Promise<ReportView> {
  const { placement } = await placementFor(caller, placementId, ["supervisor"]);
  const current = (await store.reports.get(placement.id)) ?? blankReport(placement.id);
  if (current.status !== "submitted") throw new UserError("This report isn't waiting for attestation.");
  const next: Report = { ...current, status: "returned", returnComment: requireText(comment, "Say what needs to change."), updatedAt: nowIso() };
  await store.reports.put(next.id, next);
  return reportView(placement, next, "supervisor");
}
