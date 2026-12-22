import { eventId } from "./evidence";
import type { EvidenceEvent } from "./types";

type Json = Record<string, unknown>;

export function asRecord(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

export function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function normaliseInstant(value: string): string {
  const fixed = value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const ms = Date.parse(fixed);
  if (Number.isNaN(ms)) throw new Error(`Not a timestamp: ${value}`);
  return new Date(ms).toISOString();
}

export function inRange(instant: string, from: string, to: string): boolean {
  return instant >= from && instant < to;
}

export interface IssueSummary {
  id: string;
  key: string;
  summary: string;
  projectKey: string;
  created: string;
  creatorAccountId: string | null;
}

export function parseIssue(raw: unknown): IssueSummary | null {
  const issue = asRecord(raw);
  const fields = asRecord(issue.fields);
  const key = asString(issue.key);
  const id = asString(issue.id);
  const created = asString(fields.created);
  if (!key || !id || !created) return null;
  return {
    id,
    key,
    summary: asString(fields.summary) ?? "",
    projectKey: asString(asRecord(fields.project).key) ?? key.split("-")[0] ?? "",
    created: normaliseInstant(created),
    creatorAccountId:
      asString(asRecord(fields.creator).accountId) ?? asString(asRecord(fields.reporter).accountId),
  };
}

interface IssueEventContext {
  issue: IssueSummary;
  accountId: string;
  siteUrl: string;
  from: string;
  to: string;
}

function issueEvent(
  ctx: IssueEventContext,
  kind: EvidenceEvent["kind"],
  sourceEventId: string,
  at: string,
  extra: Partial<Pick<EvidenceEvent, "fromStatus" | "toStatus" | "seconds" | "recordedAt" | "url">> = {},
): EvidenceEvent {
  return {
    id: eventId("jira", ctx.issue.key, kind, sourceEventId),
    source: "jira",
    kind,
    at,
    recordedAt: extra.recordedAt ?? null,
    objectKey: ctx.issue.key,
    objectTitle: ctx.issue.summary,
    container: ctx.issue.projectKey,
    url: extra.url ?? `${ctx.siteUrl}/browse/${ctx.issue.key}`,
    authorAccountId: ctx.accountId,
    fromStatus: extra.fromStatus ?? null,
    toStatus: extra.toStatus ?? null,
    seconds: extra.seconds ?? null,
    version: null,
  };
}

export function issueCreatedEvents(ctx: IssueEventContext): EvidenceEvent[] {
  if (ctx.issue.creatorAccountId !== ctx.accountId) return [];
  if (!inRange(ctx.issue.created, ctx.from, ctx.to)) return [];
  return [issueEvent(ctx, "issue-created", ctx.issue.id, ctx.issue.created)];
}

export function changelogEvents(ctx: IssueEventContext, rawPage: unknown): EvidenceEvent[] {
  const events: EvidenceEvent[] = [];
  for (const rawHistory of asArray(asRecord(rawPage).values)) {
    const history = asRecord(rawHistory);
    const author = asString(asRecord(history.author).accountId);
    const created = asString(history.created);
    const historyId = asString(history.id);
    if (author !== ctx.accountId || !created || !historyId) continue;
    const at = normaliseInstant(created);
    if (!inRange(at, ctx.from, ctx.to)) continue;
    asArray(history.items).forEach((rawItem, index) => {
      const item = asRecord(rawItem);
      const field = asString(item.fieldId) ?? asString(item.field);
      if (field !== "status") return;
      events.push(
        issueEvent(ctx, "status-moved", `${historyId}.${index}`, at, {
          fromStatus: asString(item.fromString),
          toStatus: asString(item.toString),
        }),
      );
    });
  }
  return events;
}

export function commentEvents(ctx: IssueEventContext, rawPage: unknown): EvidenceEvent[] {
  const events: EvidenceEvent[] = [];
  for (const rawComment of asArray(asRecord(rawPage).comments)) {
    const comment = asRecord(rawComment);
    const author = asString(asRecord(comment.author).accountId);
    const created = asString(comment.created);
    const id = asString(comment.id);
    if (author !== ctx.accountId || !created || !id) continue;
    const at = normaliseInstant(created);
    if (!inRange(at, ctx.from, ctx.to)) continue;
    events.push(
      issueEvent(ctx, "comment", id, at, {
        url: `${ctx.siteUrl}/browse/${ctx.issue.key}?focusedCommentId=${id}`,
      }),
    );
  }
  return events;
}

export function worklogEvents(ctx: IssueEventContext, rawPage: unknown): EvidenceEvent[] {
  const events: EvidenceEvent[] = [];
  for (const rawWorklog of asArray(asRecord(rawPage).worklogs)) {
    const worklog = asRecord(rawWorklog);
    const author = asString(asRecord(worklog.author).accountId);
    const started = asString(worklog.started);
    const id = asString(worklog.id);
    const seconds = asNumber(worklog.timeSpentSeconds);
    if (author !== ctx.accountId || !started || !id || seconds === null) continue;
    const at = normaliseInstant(started);
    if (!inRange(at, ctx.from, ctx.to)) continue;
    const created = asString(worklog.created);
    events.push(
      issueEvent(ctx, "worklog", id, at, {
        seconds,
        recordedAt: created ? normaliseInstant(created) : null,
        url: `${ctx.siteUrl}/browse/${ctx.issue.key}?focusedWorklogId=${id}`,
      }),
    );
  }
  return events;
}

export interface PageSummary {
  id: string;
  title: string;
  spaceKey: string;
  url: string;
}

export function parseCqlResults(raw: unknown, siteUrl: string): PageSummary[] {
  const body = asRecord(raw);
  const base = asString(asRecord(body._links).base) ?? `${siteUrl}/wiki`;
  const pages: PageSummary[] = [];
  for (const rawResult of asArray(body.results)) {
    const result = asRecord(rawResult);
    const content = asRecord(result.content);
    const id = asString(content.id);
    if (!id || asString(content.type) !== "page") continue;
    const webui = asString(asRecord(content._links).webui) ?? asString(result.url) ?? `/pages/${id}`;
    pages.push({
      id,
      title: asString(content.title) ?? asString(result.title) ?? "",
      spaceKey: asString(asRecord(content.space).key) ?? asString(asRecord(result.resultGlobalContainer).title) ?? "",
      url: `${base}${webui}`,
    });
  }
  return pages;
}

export function pageVersionEvents(
  page: PageSummary,
  rawVersions: unknown,
  accountId: string,
  from: string,
  to: string,
): EvidenceEvent[] {
  const events: EvidenceEvent[] = [];
  for (const rawVersion of asArray(asRecord(rawVersions).results)) {
    const version = asRecord(rawVersion);
    const number = asNumber(version.number);
    const author = asString(version.authorId);
    const created = asString(version.createdAt);
    if (number === null || author !== accountId || !created) continue;
    const at = normaliseInstant(created);
    if (!inRange(at, from, to)) continue;
    const kind = number === 1 ? "page-created" : "page-edited";
    events.push({
      id: eventId("confluence", page.id, kind, String(number)),
      source: "confluence",
      kind,
      at,
      recordedAt: null,
      objectKey: page.id,
      objectTitle: page.title,
      container: page.spaceKey,
      url: page.url,
      authorAccountId: accountId,
      fromStatus: null,
      toStatus: null,
      seconds: null,
      version: number,
    });
  }
  return events;
}

export function paddedJqlDate(instant: string, padDays: number): string {
  return new Date(Date.parse(instant) + padDays * 86_400_000).toISOString().slice(0, 10);
}
