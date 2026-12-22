import { webTrigger } from "@forge/api";

import { shortDate } from "../core/dates";
import { type SourceObject, sourceObjectOf } from "../core/evidence";
import { latestVersions, reviewSummary, summaryText } from "../core/metrics";
import { layoutWeek } from "../core/print";
import { signWeek as sealWeek } from "../core/signoff";
import { assertAction } from "../core/status";
import { modelToStorageHtml } from "../core/storage-html";
import type { Placement, Role, Week } from "../core/types";
import type { InboxRow, InboxView, IssuePanelView, PrintableWeek, ReviewView } from "../shared/api";
import { createPageAsApp, updatePageAsApp, userCanOpenPage } from "../integrations/confluence";
import {
  assignAsApp,
  attachPdfAsApp,
  commentAsApp,
  mapLimited,
  moveToDoneAsApp,
  userCanOpenIssue,
} from "../integrations/jira";
import { renderWeekPdf } from "../pdf/render";
import * as store from "../storage/repos";
import {
  type Caller,
  UserError,
  daysOf,
  getTemplate,
  loadPlacement,
  mustPropagate,
  rolesOn,
  nowIso,
  requireText,
  summarise,
  weekFor,
  weeksOf,
} from "./context";

export async function verifyBaseUrl(): Promise<string | null> {
  try {
    return await webTrigger.getUrl("verify-page");
  } catch (error) {
    console.error("Verify URL unavailable", error);
    return null;
  }
}

export async function printable(week: Week, placement: Placement, verifyUrl: string | null): Promise<PrintableWeek> {
  const [template, objectiveRows, visitRows] = await Promise.all([
    getTemplate(week.templateId, week.templateVersion),
    store.objectives.listBy("placementId", placement.id),
    store.visits.listBy("placementId", placement.id),
  ]);
  const visit = visitRows
    .map((row) => row.doc)
    .filter((record) => record.date >= week.weekStart && record.date <= week.weekEnd)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    week,
    days: daysOf(week, placement),
    placement: summarise(placement),
    template,
    objectives: objectiveRows.map((row) => row.doc),
    visitComment: visit ? `${visit.visitorName}, ${visit.date}: ${visit.comment}` : null,
    verifyUrl,
  };
}

const REACH_CHECK_LIMIT = 40;

async function callerCanOpen(object: SourceObject): Promise<boolean> {
  try {
    return object.source === "jira" ? await userCanOpenIssue(object.key) : await userCanOpenPage(object.key);
  } catch (error) {
    if (mustPropagate(error)) throw error;
    console.error(`Access check failed for ${object.source} ${object.key}`, error);
    return true;
  }
}

async function evidenceOutOfReach(week: Week, placement: Placement, role: Role): Promise<string[]> {
  if (role === "trainee" || placement.practice) return [];
  const refs = week.lines.flatMap((line) => line.evidence);
  const objects = new Map<string, SourceObject>();
  for (const ref of refs) {
    const object = sourceObjectOf(ref);
    if (object) objects.set(`${object.source}:${object.key}`, object);
  }
  const checked = [...objects.entries()].slice(0, REACH_CHECK_LIMIT);
  const reachable = await mapLimited(checked, 6, async ([, object]) => callerCanOpen(object));
  const blocked = new Set(checked.filter((_, index) => reachable[index] === false).map(([id]) => id));
  return refs
    .filter((ref) => {
      const object = sourceObjectOf(ref);
      return object !== null && blocked.has(`${object.source}:${object.key}`);
    })
    .map((ref) => ref.id);
}

async function reviewView(week: Week, placement: Placement, role: Role, notice: string | null = null): Promise<ReviewView> {
  const days = daysOf(week, placement);
  const isSupervisor = role === "supervisor";
  const [template, objectiveRows, outOfReach] = await Promise.all([
    getTemplate(week.templateId, week.templateVersion),
    store.objectives.listBy("placementId", placement.id),
    evidenceOutOfReach(week, placement, role),
  ]);
  return {
    week,
    days,
    placement: summarise(placement),
    template,
    summary: reviewSummary(week.lines, days),
    objectives: objectiveRows.map((row) => row.doc),
    canSign: isSupervisor && week.status === "submitted",
    canReturn: isSupervisor && week.status === "submitted",
    canReopen: isSupervisor && week.status === "closed",
    notice,
    outOfReach,
  };
}

function statusNotice(week: Week): string | null {
  if (week.status === "draft") return "This week is back with the trainee.";
  if ((week.status === "signed" || week.status === "locked") && week.signerName && week.signedAt) {
    return `Already signed by ${week.signerName} at ${week.signedAt.slice(11, 16)} UTC.`;
  }
  return null;
}

export async function getReviewWeek(caller: Caller, id: string): Promise<ReviewView> {
  const { week, placement, role } = await weekFor(caller, id, ["supervisor", "coordinator", "trainee"]);
  return reviewView(week, placement, role, statusNotice(week));
}

function inboxRow(week: Week, placement: Placement): InboxRow {
  const backed = week.lines.filter((line) => line.eventIds.length > 0 && line.kind !== "manual").length;
  return {
    weekId: week.id,
    placementId: placement.id,
    traineeName: placement.traineeName,
    weekIndex: week.weekIndex,
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    lines: week.lines.length,
    hoursSeconds: week.lines.reduce((sum, line) => sum + (line.hoursSeconds ?? 0), 0),
    evidenceShare: week.lines.length === 0 ? 0 : backed / week.lines.length,
    waitingSince: week.submittedAt,
    status: week.status,
    practice: placement.practice,
  };
}

export async function getInbox(caller: Caller): Promise<InboxView> {
  const view: InboxView = { waiting: [], returned: [], signed: [], closed: [] };
  const mine = await store.placements.listBy("supervisorAccountId", caller.accountId);
  for (const { doc: placement } of mine) {
    for (const week of latestVersions(await weeksOf(placement.id))) {
      const row = inboxRow(week, placement);
      if (week.status === "submitted") view.waiting.push(row);
      else if (week.status === "returned") view.returned.push(row);
      else if (week.status === "signed" || week.status === "locked") view.signed.push(row);
      else if (week.status === "closed") view.closed.push(row);
    }
  }
  view.waiting.sort((a, b) => (a.waitingSince ?? "").localeCompare(b.waitingSince ?? ""));
  view.signed.sort((a, b) => b.weekIndex - a.weekIndex);
  return view;
}

function pageTitle(week: Week, placement: Placement): string {
  const version = week.version > 1 ? `, version ${week.version}` : "";
  const practice = placement.practice ? " (practice)" : "";
  return `${placement.traineeName}: Week ${week.weekIndex}, ${shortDate(week.weekStart)} to ${shortDate(week.weekEnd)}, signed${version}${practice}`;
}

async function publishSigned(week: Week, placement: Placement): Promise<{ week: Week; placement: Placement; problems: string[] }> {
  const problems: string[] = [];
  const model = layoutWeek(await printable(week, placement, await verifyBaseUrl()));
  let next = week;
  let nextPlacement = placement;
  if (placement.confluenceSpaceKey) {
    try {
      if (!nextPlacement.confluenceParentPageId) {
        const parentId = await createPageAsApp(
          placement.confluenceSpaceKey,
          null,
          `Avouch logbook: ${placement.traineeName} (${placement.startDate} to ${placement.endDate})`,
          `<p>Signed weeks for ${placement.traineeName}, written by Avouch from Jira and Confluence history.</p>`,
        );
        nextPlacement = { ...nextPlacement, confluenceParentPageId: parentId };
      }
      const html = modelToStorageHtml(model);
      const previous = week.version > 1 ? (await weeksOf(placement.id)).find((other) => other.weekIndex === week.weekIndex && other.version === week.version - 1) : undefined;
      if (previous?.confluencePageId) {
        await updatePageAsApp(previous.confluencePageId, pageTitle(week, placement), html);
        next = { ...next, confluencePageId: previous.confluencePageId };
      } else {
        next = { ...next, confluencePageId: await createPageAsApp(placement.confluenceSpaceKey, nextPlacement.confluenceParentPageId, pageTitle(week, placement), html) };
      }
    } catch (error) {
      console.error("Confluence publish failed", error);
      problems.push("The Confluence page couldn't be saved.");
    }
  }
  if (week.reviewIssueKey) {
    try {
      const pdf = await renderWeekPdf(model);
      await attachPdfAsApp(week.reviewIssueKey, `avouch-week-${week.weekIndex}-v${week.version}.pdf`, pdf);
      await commentAsApp(
        week.reviewIssueKey,
        `Week ${week.weekIndex} signed by ${week.signerName ?? ""}. Verification code ${week.code ?? ""}. Fingerprint ${week.fingerprint ?? ""}.`,
        { accountId: placement.traineeAccountId, name: placement.traineeName },
      );
      await moveToDoneAsApp(week.reviewIssueKey);
    } catch (error) {
      console.error("Review item update failed", error);
      problems.push("The review work item couldn't be updated.");
    }
  }
  return { week: next, placement: nextPlacement, problems };
}

export async function signWeek(caller: Caller, id: string, comment: unknown): Promise<ReviewView & { code: string }> {
  const { week, placement, role } = await weekFor(caller, id, ["supervisor", "trainee", "coordinator"]);
  if (placement.traineeAccountId === caller.accountId) throw new UserError("You can't sign your own week.");
  if (role !== "supervisor") throw new UserError("Only the workplace supervisor signs this week.");
  if (week.status === "signed" || week.status === "locked") {
    throw new UserError(statusNotice(week) ?? "This week is already signed.");
  }
  assertAction(week, "sign", "supervisor");
  const fresh = await loadPlacement(placement.id);
  const days = daysOf(week, fresh);
  const signed = sealWeek(week, days, {
    signerAccountId: caller.accountId,
    signerName: fresh.supervisorName,
    signedAt: nowIso(),
    comment: typeof comment === "string" ? comment.trim().slice(0, 2000) : "",
    prevHash: fresh.chainHead,
  });
  const code = signed.code ?? "";
  await store.weeks.put(signed.id, signed);
  await store.codes.put(code, { weekId: signed.id, placementId: fresh.id });
  const headed = { ...fresh, chainHead: signed.fingerprint };
  await store.placements.put(headed.id, headed);

  let notice = `Signed. Week ${signed.weekIndex} is on record. Verification code ${code}.`;
  if (!fresh.practice) {
    const published = await publishSigned(signed, headed);
    await store.weeks.put(published.week.id, published.week);
    if (published.placement !== headed) await store.placements.put(published.placement.id, published.placement);
    if (published.problems.length > 0) notice = `${notice} ${published.problems.join(" ")}`;
    return { ...(await reviewView(published.week, published.placement, "supervisor", notice)), code };
  }
  return { ...(await reviewView(signed, headed, "supervisor", notice)), code };
}

export async function returnWeek(caller: Caller, id: string, comment: unknown): Promise<ReviewView> {
  const { week, placement, role } = await weekFor(caller, id, ["supervisor"]);
  assertAction(week, "return", role === "supervisor" ? "supervisor" : "trainee");
  const text = requireText(comment, "Say what needs to change.");
  const next: Week = {
    ...week,
    status: "returned",
    returnComment: text,
    returnedBy: placement.supervisorName,
    updatedAt: nowIso(),
  };
  await store.weeks.put(next.id, next);
  if (next.reviewIssueKey && !placement.practice) {
    try {
      await assignAsApp(next.reviewIssueKey, placement.traineeAccountId);
      await commentAsApp(next.reviewIssueKey, `Returned: ${text}`, { accountId: placement.traineeAccountId, name: placement.traineeName });
    } catch (error) {
      console.error("Return comment failed", error);
    }
  }
  return reviewView(next, placement, "supervisor", "This week is back with the trainee.");
}

export async function reopenWeek(caller: Caller, id: string, reason: unknown): Promise<ReviewView> {
  const { week, placement } = await weekFor(caller, id, ["supervisor"]);
  assertAction(week, "reopen", "supervisor");
  const text = requireText(reason, "Give a reason for reopening this week.");
  const next: Week = { ...week, status: "draft", reopenReason: text, submittedAt: null, updatedAt: nowIso() };
  await store.weeks.put(next.id, next);
  return reviewView(next, placement, "supervisor", "Reopened. The week is back with the trainee and will print as Signed late.");
}

export async function printableWeek(caller: Caller, id: string): Promise<PrintableWeek> {
  const { week, placement } = await weekFor(caller, id, ["trainee", "supervisor", "coordinator"]);
  return printable(week, placement, week.code ? await verifyBaseUrl() : null);
}

export async function getIssuePanel(caller: Caller, issueKey: string): Promise<IssuePanelView | null> {
  const rows = await store.weeks.listBy("reviewIssueKey", issueKey);
  const latest = rows.map((row) => row.doc).sort((a, b) => b.version - a.version)[0];
  if (!latest) return null;
  const placement = await loadPlacement(latest.placementId);
  if (rolesOn(placement, caller.accountId).length === 0) return null;
  const days = daysOf(latest, placement);
  return {
    weekId: latest.id,
    traineeName: placement.traineeName,
    weekIndex: latest.weekIndex,
    weekStart: latest.weekStart,
    weekEnd: latest.weekEnd,
    status: latest.status,
    summaryText: summaryText(reviewSummary(latest.lines, days)),
    code: latest.code,
    practice: placement.practice,
  };
}
