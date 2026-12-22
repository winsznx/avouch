import { addDays, longDate, weekIndexFor, zonedDate } from "../core/dates";
import { applyExclusions } from "../core/evidence";
import { guardProposal } from "../core/guard";
import { latestVersions } from "../core/metrics";
import { asRecord, asString } from "../core/parse";
import type { Placement, Proposal, Week } from "../core/types";
import * as store from "../storage/repos";
import { type Caller, daysOf, mustPropagate, nowIso, weeksOf } from "../resolvers/context";
import { exclusionsOf, gather } from "../resolvers/week";

type ActionResult = Record<string, unknown>;

export function callerOf(payload: unknown, context: unknown): Caller | null {
  const ctx = asRecord(context);
  const fromPrincipal = asString(asRecord(ctx.principal).accountId);
  const payloadContext = asRecord(asRecord(payload).context);
  const accountId = fromPrincipal ?? asString(ctx.accountId) ?? asString(payloadContext.accountId);
  if (!accountId) return null;
  const siteUrl = asString(payloadContext.siteUrl) ?? asString(ctx.siteUrl) ?? "";
  return { accountId, siteUrl: siteUrl.replace(/\/$/, "") };
}

function input(payload: unknown, name: string): string | null {
  const value = asString(asRecord(payload)[name]);
  return value && value.trim() !== "" ? value.trim() : null;
}

async function currentWeek(caller: Caller, weekInput: string | null): Promise<{ placement: Placement; week: Week } | null> {
  const placements = (await store.placements.listBy("traineeAccountId", caller.accountId))
    .map((row) => row.doc)
    .filter((placement) => !placement.practice)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const placement of placements) {
    const today = zonedDate(Date.now(), placement.timeZone);
    const index = weekInput && /^\d+$/.test(weekInput) ? Number(weekInput) : weekIndexFor(placement.startDate, today);
    const week = latestVersions(await weeksOf(placement.id)).find((candidate) => candidate.weekIndex === index);
    if (week) return { placement, week };
  }
  return null;
}

async function withCaller(
  name: string,
  payload: unknown,
  context: unknown,
  work: (caller: Caller) => Promise<ActionResult>,
): Promise<ActionResult> {
  const caller = callerOf(payload, context);
  console.log(`action ${name} caller=${caller?.accountId ?? "none"}`);
  if (!caller) return { error: "Avouch couldn't tell who is asking." };
  try {
    return await work(caller);
  } catch (error) {
    if (mustPropagate(error)) throw error;
    console.error(`action ${name} failed`, error);
    return { error: "Avouch couldn't read the logbook just now." };
  }
}

const NO_WEEK = { error: "No week is built yet. Open Avouch and press Build this week first." };

export async function getWeekEvidence(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("get-week-evidence", payload, context, async (caller) => {
    const found = await currentWeek(caller, input(payload, "week"));
    if (!found) return NO_WEEK;
    return {
      week: found.week.weekIndex,
      evidence: found.week.lines.flatMap((line) =>
        line.evidence.map((ref) => ({ lineId: line.id, date: line.date, title: ref.title, at: ref.at, url: ref.url })),
      ),
    };
  });
}

export async function getWeekLines(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("get-week-lines", payload, context, async (caller) => {
    const found = await currentWeek(caller, input(payload, "week"));
    if (!found) return NO_WEEK;
    const template = found.week.templateId;
    return {
      week: found.week.weekIndex,
      status: found.week.status,
      template,
      voice: template === "ihk" ? "keywords" : "full sentences",
      days: daysOf(found.week, found.placement).map((day) => ({
        date: day.date,
        dayName: longDate(day.date),
        type: day.type,
        note: day.type === "blank" ? `Nothing is recorded for ${longDate(day.date).split(" ")[0]}. I can't write that day for you.` : null,
      })),
      lines: found.week.lines.map((line) => ({
        lineId: line.id,
        date: line.date,
        kind: line.kind,
        text: line.text,
        hours: line.hoursSeconds !== null ? line.hoursSeconds / 3600 : null,
        evidence: line.evidence.map((ref) => ref.title),
      })),
    };
  });
}

export async function findMissing(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("find-missing", payload, context, async (caller) => {
    const found = await currentWeek(caller, input(payload, "week"));
    if (!found) return NO_WEEK;
    const gathered = await gather(caller, found.placement, found.week.weekStart);
    const { included } = applyExclusions(gathered.events, await exclusionsOf(caller.accountId));
    const known = new Set(found.week.lines.flatMap((line) => line.eventIds));
    const missing = included.filter((event) => !known.has(event.id));
    return {
      week: found.week.weekIndex,
      eventsWithoutLine: missing.map((event) => ({
        eventId: event.id,
        date: zonedDate(event.at, found.placement.timeZone),
        what: `${event.kind} ${event.objectKey} ${event.objectTitle}`.trim(),
      })),
      blankDays: daysOf(found.week, found.placement)
        .filter((day) => day.type === "blank")
        .map((day) => ({ date: day.date, note: `Nothing is recorded for ${longDate(day.date).split(" ")[0]}. I can't write that day for you.` })),
    };
  });
}

export async function proposeLines(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("propose-lines", payload, context, async (caller) => {
    const found = await currentWeek(caller, input(payload, "week"));
    if (!found) return NO_WEEK;
    const { week, placement } = found;
    if (week.status !== "draft" && week.status !== "returned") return { error: "This week isn't a draft, so it can't take suggestions." };
    const text = input(payload, "text") ?? "";
    const lineId = input(payload, "lineId");
    const line = lineId ? (week.lines.find((candidate) => candidate.id === lineId) ?? null) : null;
    if (lineId && !line) return { error: "That line isn't in this week." };
    const eventIds = (input(payload, "eventIds") ?? "").split(",").map((id) => id.trim()).filter((id) => id !== "");
    let events: Awaited<ReturnType<typeof gather>>["events"] = [];
    if (!line) {
      if (eventIds.length === 0) {
        const date = input(payload, "date");
        return { error: date ? `Nothing is recorded for ${longDate(date).split(" ")[0]}. I can't write that day for you.` : "Name the line or the events to write from." };
      }
      const gathered = await gather(caller, placement, week.weekStart);
      const { included } = applyExclusions(gathered.events, await exclusionsOf(caller.accountId));
      events = included.filter((event) => eventIds.includes(event.id));
      if (events.length === 0) return { error: "Those events aren't in this week's evidence." };
    }
    const verdict = guardProposal(text, line, events);
    if (!verdict.ok) return { error: verdict.reason };
    const firstEvent = events[0];
    const proposal: Proposal = {
      id: store.newId("prop"),
      weekId: week.id,
      lineId: line?.id ?? null,
      date: line?.date ?? (firstEvent ? zonedDate(firstEvent.at, placement.timeZone) : week.weekStart),
      text: text.trim(),
      eventIds: line ? line.eventIds : events.map((event) => event.id),
      evidence: line ? line.evidence : events.map((event) => ({ id: event.id, source: event.source, url: event.url, at: event.at, title: `${event.objectKey} ${event.kind}` })),
      hoursSeconds: line ? line.hoursSeconds : events.reduce<number | null>((sum, event) => (event.seconds === null ? sum : (sum ?? 0) + event.seconds), null),
      status: "pending",
      createdAt: nowIso(),
    };
    await store.proposals.put(proposal.id, proposal);
    return { proposed: true, proposalId: proposal.id, note: "The suggestion is waiting in the week editor for the trainee to accept or reject." };
  });
}

function visibleToSupervisor(week: Week): boolean {
  return week.status === "submitted" || week.status === "signed" || week.status === "locked";
}

export async function getTraineeDay(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("get-trainee-day", payload, context, async (caller) => {
    const date = input(payload, "date");
    const name = (input(payload, "trainee") ?? "").toLowerCase();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Give the date as YYYY-MM-DD." };
    const supervised = (await store.placements.listBy("supervisorAccountId", caller.accountId)).map((row) => row.doc);
    const matches = supervised.filter((placement) => name === "" || placement.traineeName.toLowerCase().includes(name));
    if (matches.length === 0) return { error: "You don't supervise a trainee by that name." };
    const days = [];
    for (const placement of matches) {
      const weeks = latestVersions(await weeksOf(placement.id)).filter(visibleToSupervisor);
      const week = weeks.find((candidate) => candidate.weekStart <= date && addDays(candidate.weekStart, 6) >= date);
      if (!week) {
        days.push({ trainee: placement.traineeName, date, note: "That week hasn't been submitted yet." });
        continue;
      }
      const day = daysOf(week, placement).find((candidate) => candidate.date === date);
      days.push({
        trainee: placement.traineeName,
        date,
        week: week.weekIndex,
        status: week.status,
        dayType: day?.type ?? "rest",
        lines: week.lines.filter((line) => line.date === date).map((line) => ({ text: line.text, kind: line.kind, evidence: line.evidence.map((ref) => ref.title) })),
      });
    }
    return { days };
  });
}

export async function listUnlogged(payload: unknown, context: unknown): Promise<ActionResult> {
  return withCaller("list-unlogged", payload, context, async (caller) => {
    const [supervised, coordinated] = await Promise.all([
      store.placements.listBy("supervisorAccountId", caller.accountId),
      store.placements.listBy("coordinatorAccountId", caller.accountId),
    ]);
    const byId = new Map<string, Placement>();
    for (const row of [...supervised, ...coordinated]) byId.set(row.id, row.doc);
    const unlogged = [];
    for (const placement of byId.values()) {
      const today = zonedDate(Date.now(), placement.timeZone);
      if (today < placement.startDate || today > placement.endDate) continue;
      const index = weekIndexFor(placement.startDate, today);
      const week = latestVersions(await weeksOf(placement.id)).find((candidate) => candidate.weekIndex === index);
      if (!week || week.status === "draft" || week.status === "returned" || week.status === "closed") {
        unlogged.push({ trainee: placement.traineeName, week: index, status: week?.status ?? "not started", practice: placement.practice });
      }
    }
    if (byId.size === 0) return { error: "You don't supervise or coordinate any trainees." };
    return { unlogged };
  });
}
