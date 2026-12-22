import { addDays, weekCount, weekRangeUtc, weekStartFor, zonedDate } from "../core/dates";
import { applyExclusions, emptyExclusions, exclusionReason, mergeLines, reconcile, sortLines } from "../core/evidence";
import { amendmentDraft } from "../core/signoff";
import { amendmentDeadline, assertAction, isEditable } from "../core/status";
import type { EvidenceEvent, EvidenceSource, Exclusions, Feed, Line, OffDayType, Placement, Role, Week } from "../core/types";
import type { EvidenceView, WeekView } from "../shared/api";
import { gatherConfluence } from "../integrations/confluence";
import { assignAsApp, commentAsApp, createIssueAsApp, gatherJira, siteBaseUrl } from "../integrations/jira";
import * as store from "../storage/repos";
import {
  type Caller,
  UserError,
  daysOf,
  getTemplate,
  mustPropagate,
  nowIso,
  placementFor,
  requireDate,
  requireText,
  summarise,
  weekFor,
} from "./context";

const FEEDS: Feed[] = ["work", "instruction", "school", "offJob"];
const OFF_DAYS: OffDayType[] = ["leave", "sick", "holiday", "school", "rest"];

export function weekId(placementId: string, weekIndex: number, version: number): string {
  return `${placementId}:w${weekIndex}:v${version}`;
}

export interface Gathered {
  events: EvidenceEvent[];
  sourceErrors: EvidenceSource[];
  ms: number;
}

export async function gather(caller: Caller, placement: Placement, weekStart: string): Promise<Gathered> {
  const started = Date.now();
  if (!caller.siteUrl) caller = { ...caller, siteUrl: await siteBaseUrl() };
  const { from, to } = weekRangeUtc(weekStart, placement.timeZone);
  const sourceErrors: EvidenceSource[] = [];
  const [jira, confluence] = await Promise.all([
    gatherJira(caller.accountId, caller.siteUrl, from, to).catch((error: unknown) => {
      if (mustPropagate(error)) throw error;
      console.error("Jira gather failed", error);
      sourceErrors.push("jira");
      return [];
    }),
    gatherConfluence(caller.accountId, caller.siteUrl, from, to).catch((error: unknown) => {
      if (mustPropagate(error)) throw error;
      console.error("Confluence gather failed", error);
      sourceErrors.push("confluence");
      return [];
    }),
  ]);
  const ms = Date.now() - started;
  console.log(`gather ${placement.id} ${weekStart}: jira=${jira.length} confluence=${confluence.length} in ${ms}ms`);
  return { events: [...jira, ...confluence], sourceErrors, ms };
}

export async function exclusionsOf(accountId: string): Promise<Exclusions> {
  return (await store.exclusions.get(accountId)) ?? emptyExclusions(accountId);
}

function excludedByDay(excluded: { event: EvidenceEvent }[], timeZone: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { event } of excluded) {
    const date = zonedDate(event.at, timeZone);
    counts[date] = (counts[date] ?? 0) + 1;
  }
  return counts;
}

export function refreshNotice(added: number): string {
  if (added === 0) return "No new events found. Your edits are kept.";
  return `${added} new ${added === 1 ? "event" : "events"} found. Your edits are kept.`;
}

async function applyGather(caller: Caller, week: Week, placement: Placement): Promise<{ week: Week; added: number; sourceErrors: EvidenceSource[] }> {
  const gathered = await gather(caller, placement, week.weekStart);
  const exclusions = await exclusionsOf(caller.accountId);
  const { included, excluded } = applyExclusions(gathered.events, exclusions);
  const excludedIds = new Set(excluded.map((entry) => entry.event.id));
  const result = reconcile(week.lines, included, excludedIds, placement.timeZone);
  const inWeek = result.lines.filter((line) => line.date >= week.weekStart && line.date <= week.weekEnd);
  return {
    week: {
      ...week,
      lines: inWeek,
      excludedByDay: excludedByDay(excluded, placement.timeZone),
      eventCount: gathered.events.length,
      excludedCount: excluded.length,
      gatheredAt: nowIso(),
      updatedAt: nowIso(),
    },
    added: result.added,
    sourceErrors: gathered.sourceErrors,
  };
}

function readOnlyReason(week: Week, placement: Placement, role: Role): string | null {
  if (role !== "trainee") return "Only the trainee edits this week.";
  if (week.weekStart > placement.endDate || week.weekEnd < placement.startDate) return "This week is outside the placement dates.";
  switch (week.status) {
    case "submitted":
      return "This week is with your supervisor.";
    case "signed":
      return "This week is signed.";
    case "locked":
      return "This week is locked.";
    case "closed":
      return "Closed without a submission. Ask your supervisor to reopen it.";
    default:
      return null;
  }
}

export async function weekView(
  week: Week,
  placement: Placement,
  role: Role,
  notice: string | null = null,
  sourceErrors: EvidenceSource[] = [],
): Promise<WeekView> {
  const [template, proposalRows, objectiveRows] = await Promise.all([
    getTemplate(week.templateId, week.templateVersion),
    role === "trainee" ? store.proposals.listBy("weekId", week.id) : Promise.resolve([]),
    store.objectives.listBy("placementId", placement.id),
  ]);
  const reason = readOnlyReason(week, placement, role);
  return {
    week,
    days: daysOf(week, placement),
    placement: summarise(placement),
    template,
    proposals: proposalRows.map((row) => row.doc).filter((proposal) => proposal.status === "pending"),
    objectives: objectiveRows.map((row) => row.doc).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    viewerRole: role,
    readOnly: reason !== null,
    readOnlyReason: reason,
    notice,
    sourceErrors,
  };
}

export function blankWeek(placement: Placement, weekIndex: number, version: number, templateVersion: number): Week {
  const weekStart = weekStartFor(placement.startDate, weekIndex);
  const now = nowIso();
  return {
    id: weekId(placement.id, weekIndex, version),
    placementId: placement.id,
    practice: placement.practice,
    weekIndex,
    version,
    weekStart,
    weekEnd: addDays(weekStart, 6),
    status: "draft",
    templateId: placement.templateId,
    templateVersion,
    lines: [],
    dayOverrides: {},
    excludedByDay: {},
    supervisorComment: "",
    returnComment: null,
    returnedBy: null,
    submittedAt: null,
    signedAt: null,
    signerAccountId: null,
    signerName: null,
    fingerprint: null,
    prevHash: null,
    code: null,
    signedDays: null,
    reopenReason: null,
    supersededBy: null,
    reviewIssueKey: null,
    confluencePageId: null,
    gatheredAt: null,
    eventCount: 0,
    excludedCount: 0,
    updatedAt: now,
  };
}

export async function buildWeek(caller: Caller, placementId: string, weekIndex: number): Promise<{ weekId: string }> {
  const { placement } = await placementFor(caller, placementId, ["trainee"]);
  if (!Number.isInteger(weekIndex) || weekIndex < 1 || weekIndex > weekCount(placement.startDate, placement.endDate)) {
    throw new UserError("That week is outside the placement dates.");
  }
  const existing = (await store.weeks.listBy("placementId", placement.id))
    .map((row) => row.doc)
    .filter((week) => week.weekIndex === weekIndex)
    .sort((a, b) => b.version - a.version)[0];
  if (existing) return { weekId: existing.id };
  const template = await getTemplate(placement.templateId);
  const draft = blankWeek(placement, weekIndex, 1, template.version);
  const created = await store.weeks.create(draft.id, draft);
  if (!created || placement.practice) return { weekId: draft.id };
  const { week } = await applyGather(caller, draft, placement);
  await store.weeks.put(week.id, week);
  return { weekId: week.id };
}

export async function getWeek(caller: Caller, id: string): Promise<WeekView> {
  const { week, placement, role } = await weekFor(caller, id, ["trainee", "supervisor", "coordinator"]);
  return weekView(week, placement, role);
}

async function editable(caller: Caller, id: string): Promise<{ week: Week; placement: Placement }> {
  const { week, placement } = await weekFor(caller, id, ["trainee"]);
  assertAction(week, "edit", "trainee");
  if (week.weekStart > placement.endDate || week.weekEnd < placement.startDate) {
    throw new UserError("This week is outside the placement dates.");
  }
  return { week, placement };
}

async function saveAndView(week: Week, placement: Placement, notice: string | null = null, sourceErrors: EvidenceSource[] = []): Promise<WeekView> {
  const next = { ...week, lines: sortLines(week.lines), updatedAt: nowIso() };
  await store.weeks.put(next.id, next);
  return weekView(next, placement, "trainee", notice, sourceErrors);
}

export async function refreshWeek(caller: Caller, id: string): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  if (placement.practice) return weekView(week, placement, "trainee", "Practice weeks use sample evidence.");
  const result = await applyGather(caller, week, placement);
  const notice = result.sourceErrors.includes("confluence") && !result.sourceErrors.includes("jira")
    ? "Confluence couldn't be read. Jira evidence is shown."
    : refreshNotice(result.added);
  return saveAndView(result.week, placement, notice, result.sourceErrors);
}

function findLine(week: Week, lineId: string): Line {
  const line = week.lines.find((candidate) => candidate.id === lineId);
  if (!line) throw new UserError("That line is no longer in this week.");
  return line;
}

function replaceLine(week: Week, line: Line): Week {
  return { ...week, lines: week.lines.map((candidate) => (candidate.id === line.id ? line : candidate)) };
}

function validHours(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 24 * 3600) {
    throw new UserError("Hours must be between 0 and 24.");
  }
  return Math.round(value);
}

export async function editLine(caller: Caller, id: string, lineId: string, text: unknown, hours: unknown): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  const nextText = requireText(text, "A line needs some text.", 500);
  const nextHours = validHours(hours);
  const textChanged = nextText !== line.text;
  const hoursChanged = nextHours !== line.hoursSeconds;
  const next: Line = {
    ...line,
    text: nextText,
    hoursSeconds: nextHours,
    hoursManual: hoursChanged ? nextHours !== null : line.hoursManual,
    kind: line.kind === "manual" ? "manual" : textChanged ? "reworded" : line.kind,
    originalText: textChanged && line.kind !== "manual" ? (line.originalText ?? line.text) : line.originalText,
    edited: true,
  };
  return saveAndView(replaceLine(week, next), placement);
}

export async function tagLine(caller: Caller, id: string, lineId: string, codes: unknown): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  const list = Array.isArray(codes) ? codes.filter((code): code is string => typeof code === "string").slice(0, 20) : [];
  return saveAndView(replaceLine(week, { ...line, objectiveCodes: [...new Set(list)], edited: true }), placement);
}

export async function setLineFeed(caller: Caller, id: string, lineId: string, feed: unknown): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  const chosen = FEEDS.find((candidate) => candidate === feed);
  if (!chosen) throw new UserError("Pick where this line belongs on the form.");
  return saveAndView(replaceLine(week, { ...line, feed: chosen, edited: true }), placement);
}

export async function revertLine(caller: Caller, id: string, lineId: string): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  if (line.kind === "manual") throw new UserError("A manual line has no original to go back to.");
  const next: Line = {
    ...line,
    text: line.originalText ?? line.text,
    originalText: null,
    kind: "evidence",
    hoursManual: false,
    edited: false,
  };
  return saveAndView(replaceLine(week, next), placement);
}

export async function excludeLine(caller: Caller, id: string, lineId: string): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  if (line.eventIds.length > 0) {
    const exclusions = await exclusionsOf(caller.accountId);
    await store.exclusions.put(caller.accountId, {
      ...exclusions,
      events: [...new Set([...exclusions.events, ...line.eventIds])],
    });
  }
  const excludedByDayNext = { ...week.excludedByDay, [line.date]: (week.excludedByDay[line.date] ?? 0) + line.eventIds.length };
  return saveAndView(
    {
      ...week,
      lines: week.lines.filter((candidate) => candidate.id !== lineId),
      excludedByDay: excludedByDayNext,
      excludedCount: week.excludedCount + line.eventIds.length,
    },
    placement,
  );
}

export async function removeLine(caller: Caller, id: string, lineId: string): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const line = findLine(week, lineId);
  if (line.kind !== "manual") return excludeLine(caller, id, lineId);
  return saveAndView({ ...week, lines: week.lines.filter((candidate) => candidate.id !== lineId) }, placement);
}

export async function mergeWeekLines(caller: Caller, id: string, lineIds: unknown): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const ids = Array.isArray(lineIds) ? lineIds.filter((value): value is string => typeof value === "string") : [];
  try {
    return await saveAndView({ ...week, lines: mergeLines(week.lines, ids) }, placement);
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(error instanceof Error ? error.message : "Couldn't merge those lines.");
  }
}

export async function addManualLine(
  caller: Caller,
  id: string,
  date: unknown,
  text: unknown,
  hours: unknown,
  feed: unknown,
): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const day = requireDate(date, "Offline work");
  if (day < week.weekStart || day > week.weekEnd) throw new UserError("That day isn't in this week.");
  const hoursSeconds = validHours(hours);
  const line: Line = {
    id: store.newId("manual"),
    date: day,
    kind: "manual",
    text: requireText(text, "Say what you did.", 500),
    originalText: null,
    hoursSeconds,
    hoursManual: hoursSeconds !== null,
    objectiveCodes: [],
    evidence: [],
    eventIds: [],
    feed: FEEDS.find((candidate) => candidate === feed) ?? "work",
    edited: true,
    vanished: false,
  };
  return saveAndView({ ...week, lines: [...week.lines, line] }, placement);
}

export async function setDayType(caller: Caller, id: string, date: unknown, type: unknown): Promise<WeekView> {
  const { week, placement } = await editable(caller, id);
  const day = requireDate(date, "The day");
  if (day < week.weekStart || day > week.weekEnd) throw new UserError("That day isn't in this week.");
  const overrides = { ...week.dayOverrides };
  const chosen = OFF_DAYS.find((candidate) => candidate === type);
  if (chosen) overrides[day] = chosen;
  else delete overrides[day];
  return saveAndView({ ...week, dayOverrides: overrides }, placement);
}

export async function submitWeek(caller: Caller, id: string): Promise<WeekView> {
  const { week, placement } = await weekFor(caller, id, ["trainee"]);
  assertAction(week, "submit", "trainee");
  if (placement.traineeAccountId === placement.supervisorAccountId) throw new UserError("You can't sign your own week.");
  if (placement.supervisorAccountId === "unassigned") throw new UserError("Pick a workplace supervisor in Settings first.");
  const submitted: Week = { ...week, status: "submitted", submittedAt: nowIso(), updatedAt: nowIso() };
  let notice: string | null = null;
  if (!placement.practice && placement.jiraProjectKey) {
    try {
      if (submitted.reviewIssueKey) {
        await assignAsApp(submitted.reviewIssueKey, placement.supervisorAccountId);
        await commentAsApp(submitted.reviewIssueKey, `Week ${week.weekIndex} was resubmitted for signature.`, {
          accountId: placement.supervisorAccountId,
          name: placement.supervisorName,
        });
      } else {
        submitted.reviewIssueKey = await createIssueAsApp(
          placement.jiraProjectKey,
          `Avouch: sign week ${week.weekIndex} for ${placement.traineeName}`,
          `Week ${week.weekIndex}, ${week.weekStart} to ${week.weekEnd}, is waiting for your signature in Avouch.`,
          placement.supervisorAccountId,
          ["avouch-review"],
        );
      }
    } catch (error) {
      console.error("Review work item failed", error);
      notice = "Sent. The review work item couldn't be created in Jira, so your supervisor will find it in Avouch.";
    }
  }
  await store.weeks.put(submitted.id, submitted);
  return weekView(submitted, placement, "trainee", notice ?? `Sent to ${placement.supervisorName}.`);
}

export async function withdrawWeek(caller: Caller, id: string): Promise<WeekView> {
  const { week, placement } = await weekFor(caller, id, ["trainee"]);
  assertAction(week, "withdraw", "trainee");
  const next: Week = { ...week, status: "draft", submittedAt: null, updatedAt: nowIso() };
  await store.weeks.put(next.id, next);
  if (next.reviewIssueKey && !placement.practice) {
    await assignAsApp(next.reviewIssueKey, placement.traineeAccountId).catch((error: unknown) => {
      console.error("Reassign on withdraw failed", error);
    });
  }
  return weekView(next, placement, "trainee", "This week is back with you.");
}

export async function requestAmendment(caller: Caller, id: string): Promise<{ weekId: string }> {
  const { week, placement } = await weekFor(caller, id, ["trainee"]);
  assertAction(week, "amend", "trainee");
  if (week.signedAt && amendmentDeadline(week.signedAt, placement) < nowIso()) {
    throw new UserError("The amendment window for this week has passed.");
  }
  const next = amendmentDraft(week, weekId(placement.id, week.weekIndex, week.version + 1), nowIso());
  const created = await store.weeks.create(next.id, next);
  if (created) await store.weeks.put(week.id, { ...week, supersededBy: next.id });
  return { weekId: next.id };
}

export async function decideProposal(caller: Caller, proposalId: string, accept: boolean): Promise<WeekView> {
  const proposal = await store.proposals.get(proposalId);
  if (!proposal) throw new UserError("That suggestion is gone.");
  const { week, placement } = await editable(caller, proposal.weekId);
  if (proposal.status !== "pending") return weekView(week, placement, "trainee");
  await store.proposals.put(proposal.id, { ...proposal, status: accept ? "accepted" : "rejected" });
  if (!accept) return weekView(week, placement, "trainee");
  if (proposal.lineId) {
    const line = findLine(week, proposal.lineId);
    const next: Line = {
      ...line,
      text: proposal.text,
      originalText: line.originalText ?? line.text,
      kind: line.kind === "manual" ? "manual" : "reworded",
      edited: true,
    };
    return saveAndView(replaceLine(week, next), placement);
  }
  const line: Line = {
    id: store.newId("line"),
    date: proposal.date,
    kind: "reworded",
    text: proposal.text,
    originalText: proposal.evidence.map((ref) => ref.title).join(" / "),
    hoursSeconds: proposal.hoursSeconds,
    hoursManual: false,
    objectiveCodes: [],
    evidence: proposal.evidence,
    eventIds: proposal.eventIds,
    feed: "work",
    edited: true,
    vanished: false,
  };
  return saveAndView({ ...week, lines: [...week.lines, line] }, placement);
}

export async function evidenceView(caller: Caller, id: string): Promise<EvidenceView> {
  const { week, placement } = await weekFor(caller, id, ["trainee"]);
  if (placement.practice) {
    const rows = week.lines.flatMap((line) =>
      line.evidence.map((ref) => ({
        event: {
          id: ref.id,
          source: ref.source,
          kind: "comment" as const,
          at: ref.at,
          recordedAt: null,
          objectKey: ref.title.split(" ")[0] ?? "",
          objectTitle: ref.title,
          container: "SAMP",
          url: ref.url,
          authorAccountId: caller.accountId,
          fromStatus: null,
          toStatus: null,
          seconds: null,
          version: null,
        },
        included: true,
        excludedBy: null,
      })),
    );
    return { weekId: week.id, rows, found: rows.length, excluded: 0, inWeek: rows.length, sourceErrors: [] };
  }
  const gathered = await gather(caller, placement, week.weekStart);
  const exclusions = await exclusionsOf(caller.accountId);
  const rows = gathered.events
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((event) => {
      const by = exclusionReason(event, exclusions);
      return { event, included: by === null, excludedBy: by };
    });
  const excluded = rows.filter((row) => !row.included).length;
  return {
    weekId: week.id,
    rows,
    found: rows.length,
    excluded,
    inWeek: rows.length - excluded,
    sourceErrors: gathered.sourceErrors,
  };
}

export async function setEventIncluded(caller: Caller, id: string, eventIdValue: string, included: boolean): Promise<EvidenceView> {
  const { week, placement } = await editable(caller, id);
  const exclusions = await exclusionsOf(caller.accountId);
  const events = included
    ? exclusions.events.filter((value) => value !== eventIdValue)
    : [...new Set([...exclusions.events, eventIdValue])];
  await store.exclusions.put(caller.accountId, { ...exclusions, events });
  if (!placement.practice) {
    const result = await applyGather(caller, week, placement);
    await store.weeks.put(result.week.id, result.week);
  }
  return evidenceView(caller, id);
}

function lineMatches(line: Line, exclusions: Exclusions): boolean {
  return line.eventIds.some((eventIdValue) => {
    const [source, objectKey] = eventIdValue.split(":");
    if (!objectKey) return false;
    if (exclusions.items.includes(objectKey) || exclusions.events.includes(eventIdValue)) return true;
    if (source === "jira") return exclusions.projects.includes(objectKey.split("-")[0] ?? "");
    return line.evidence.some((ref) => exclusions.spaces.some((space) => ref.url.includes(`/spaces/${space}/`)));
  });
}

export async function saveExclusions(caller: Caller, projects: unknown, spaces: unknown, items: unknown): Promise<Exclusions> {
  const clean = (value: unknown): string[] =>
    Array.isArray(value)
      ? [...new Set(value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "").map((entry) => entry.trim()))].slice(0, 200)
      : [];
  const current = await exclusionsOf(caller.accountId);
  const next: Exclusions = { ...current, projects: clean(projects), spaces: clean(spaces), items: clean(items) };
  await store.exclusions.put(caller.accountId, next);
  const mine = await store.placements.listBy("traineeAccountId", caller.accountId);
  for (const { doc: placement } of mine) {
    for (const { doc: week } of await store.weeks.listBy("placementId", placement.id)) {
      if (!isEditable(week.status)) continue;
      const kept = week.lines.filter((line) => !lineMatches(line, next));
      if (kept.length !== week.lines.length) await store.weeks.put(week.id, { ...week, lines: kept, updatedAt: nowIso() });
    }
  }
  return next;
}

