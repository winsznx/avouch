import api, { route } from "@forge/api";

import {
  asArray,
  asRecord,
  asString,
  changelogEvents,
  commentEvents,
  issueCreatedEvents,
  paddedJqlDate,
  parseIssue,
  worklogEvents,
  type IssueSummary,
} from "../core/parse";
import type { EvidenceEvent } from "../core/types";
import type { PersonOption, PickerOption } from "../shared/api";

export class SourceError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Requester = Pick<ReturnType<typeof api.asApp>, "requestJira">;

async function json(requester: Requester, path: ReturnType<typeof route>, init?: { method: string; body: string }): Promise<unknown> {
  const response = await requester.requestJira(path, {
    method: init?.method ?? "GET",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: init?.body,
  });
  if (!response.ok) throw new SourceError(response.status, `Jira ${response.status} on ${path.value}`);
  if (response.status === 204) return {};
  return response.json();
}

export interface Myself {
  accountId: string;
  displayName: string;
  timeZone: string;
}

export async function myself(): Promise<Myself> {
  const body = asRecord(await json(api.asUser(), route`/rest/api/3/myself`));
  return {
    accountId: asString(body.accountId) ?? "",
    displayName: asString(body.displayName) ?? "",
    timeZone: asString(body.timeZone) ?? "UTC",
  };
}

export async function siteBaseUrl(): Promise<string> {
  const body = asRecord(await json(api.asUser(), route`/rest/api/3/serverInfo`));
  return (asString(body.baseUrl) ?? "").replace(/\/$/, "");
}

export async function userCanOpenIssue(key: string): Promise<boolean> {
  try {
    await json(api.asUser(), route`/rest/api/3/issue/${key}?fields=none`);
    return true;
  } catch (error) {
    if (error instanceof SourceError && (error.status === 403 || error.status === 404)) return false;
    throw error;
  }
}

export async function displayNameOf(accountId: string): Promise<string> {
  try {
    const body = asRecord(await json(api.asApp(), route`/rest/api/3/user?accountId=${accountId}`));
    return asString(body.displayName) ?? "Unknown person";
  } catch (error) {
    if (error instanceof SourceError) return "Unknown person";
    throw error;
  }
}

export async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) results[index] = await task(item);
    }
  });
  await Promise.all(workers);
  return results;
}

async function searchIssues(jql: string, max: number): Promise<IssueSummary[]> {
  const issues: IssueSummary[] = [];
  let nextPageToken: string | undefined;
  do {
    const body = asRecord(
      await json(api.asUser(), route`/rest/api/3/search/jql`, {
        method: "POST",
        body: JSON.stringify({
          jql,
          fields: ["summary", "created", "creator", "reporter", "project"],
          maxResults: 50,
          nextPageToken,
        }),
      }),
    );
    for (const raw of asArray(body.issues)) {
      const issue = parseIssue(raw);
      if (issue) issues.push(issue);
    }
    nextPageToken = asString(body.nextPageToken) ?? undefined;
  } while (nextPageToken && issues.length < max);
  return issues.slice(0, max);
}

export function weekJql(accountId: string, from: string, to: string): string {
  const start = paddedJqlDate(from, -1);
  const end = paddedJqlDate(to, 1);
  return [
    `issuekey in updatedBy("${accountId}", "${start}", "${end}")`,
    `(worklogAuthor = "${accountId}" AND worklogDate >= "${start}" AND worklogDate <= "${end}")`,
    `(reporter = "${accountId}" AND created >= "${start}" AND created <= "${end}")`,
  ].join(" OR ");
}

export async function gatherJira(accountId: string, siteUrl: string, from: string, to: string): Promise<EvidenceEvent[]> {
  const issues = await searchIssues(`${weekJql(accountId, from, to)} ORDER BY updated DESC`, 60);
  const startedAfter = Date.parse(from) - 86_400_000;
  const perIssue = await mapLimited(issues, 5, async (issue) => {
    const ctx = { issue, accountId, siteUrl, from, to };
    const [changelog, comments, worklogs] = await Promise.all([
      json(api.asUser(), route`/rest/api/3/issue/${issue.key}/changelog?maxResults=100`),
      json(api.asUser(), route`/rest/api/3/issue/${issue.key}/comment?maxResults=100&orderBy=-created`),
      json(api.asUser(), route`/rest/api/3/issue/${issue.key}/worklog?startedAfter=${startedAfter}&maxResults=100`),
    ]);
    return [
      ...issueCreatedEvents(ctx),
      ...changelogEvents(ctx, changelog),
      ...commentEvents(ctx, comments),
      ...worklogEvents(ctx, worklogs),
    ];
  });
  return perIssue.flat();
}

export async function searchUsers(query: string): Promise<PersonOption[]> {
  const body = await json(api.asUser(), route`/rest/api/3/user/search?query=${query}&maxResults=10`);
  return asArray(body)
    .map(asRecord)
    .filter((user) => asString(user.accountType) === "atlassian")
    .map((user) => ({ accountId: asString(user.accountId) ?? "", displayName: asString(user.displayName) ?? "" }))
    .filter((user) => user.accountId !== "");
}

export async function listProjects(): Promise<PickerOption[]> {
  const body = asRecord(await json(api.asUser(), route`/rest/api/3/project/search?maxResults=100&orderBy=name`));
  return asArray(body.values)
    .map(asRecord)
    .map((project) => ({ key: asString(project.key) ?? "", name: asString(project.name) ?? "" }))
    .filter((project) => project.key !== "");
}

export async function isSiteAdmin(): Promise<boolean> {
  const body = asRecord(await json(api.asUser(), route`/rest/api/3/mypermissions?permissions=ADMINISTER`));
  return asRecord(asRecord(body.permissions).ADMINISTER).havePermission === true;
}

function adfText(text: string, mention: { accountId: string; name: string } | null): unknown {
  const content: unknown[] = [];
  if (mention) {
    content.push({ type: "mention", attrs: { id: mention.accountId, text: `@${mention.name}` } });
    content.push({ type: "text", text: " " });
  }
  content.push({ type: "text", text });
  return { type: "doc", version: 1, content: [{ type: "paragraph", content }] };
}

export async function commentAsApp(
  issueKey: string,
  text: string,
  mention: { accountId: string; name: string } | null,
): Promise<void> {
  await json(api.asApp(), route`/rest/api/3/issue/${issueKey}/comment`, {
    method: "POST",
    body: JSON.stringify({ body: adfText(text, mention) }),
  });
}

async function taskTypeId(projectKey: string): Promise<string | null> {
  const body = asRecord(await json(api.asApp(), route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`));
  const types = asArray(body.issueTypes ?? body.values).map(asRecord);
  const standard = types.filter((type) => type.subtask !== true);
  const task = standard.find((type) => asString(type.name) === "Task") ?? standard[0];
  return task ? asString(task.id) : null;
}

export async function createIssueAsApp(
  projectKey: string,
  summary: string,
  description: string,
  assigneeAccountId: string | null,
  labels: string[],
): Promise<string> {
  const typeId = await taskTypeId(projectKey);
  if (!typeId) throw new SourceError(400, `No work item type in ${projectKey}`);
  const fields: Record<string, unknown> = {
    project: { key: projectKey },
    issuetype: { id: typeId },
    summary,
    description: adfText(description, null),
    labels,
  };
  if (assigneeAccountId) fields.assignee = { accountId: assigneeAccountId };
  const body = asRecord(await json(api.asApp(), route`/rest/api/3/issue`, { method: "POST", body: JSON.stringify({ fields }) }));
  const key = asString(body.key);
  if (!key) throw new SourceError(500, "Jira returned no key");
  return key;
}

export async function assignAsApp(issueKey: string, accountId: string | null): Promise<void> {
  await json(api.asApp(), route`/rest/api/3/issue/${issueKey}/assignee`, {
    method: "PUT",
    body: JSON.stringify({ accountId }),
  });
}

export async function moveToDoneAsApp(issueKey: string): Promise<boolean> {
  const body = asRecord(await json(api.asApp(), route`/rest/api/3/issue/${issueKey}/transitions`));
  const done = asArray(body.transitions)
    .map(asRecord)
    .find((transition) => asString(asRecord(asRecord(transition.to).statusCategory).key) === "done");
  const id = done ? asString(done.id) : null;
  if (!id) return false;
  await json(api.asApp(), route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: "POST",
    body: JSON.stringify({ transition: { id } }),
  });
  return true;
}

export function multipartPdf(filename: string, bytes: Uint8Array, boundary: string): ArrayBuffer {
  const encoder = new TextEncoder();
  const head = encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename.replace(/"/g, "")}"\r\nContent-Type: application/pdf\r\n\r\n`,
  );
  const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
  const out = new Uint8Array(head.length + bytes.length + tail.length);
  out.set(head, 0);
  out.set(bytes, head.length);
  out.set(tail, head.length + bytes.length);
  return out.buffer;
}

export async function attachPdfAsApp(issueKey: string, filename: string, bytes: Uint8Array): Promise<void> {
  const boundary = `avouch${Date.now().toString(16)}`;
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/attachments`, {
    method: "POST",
    headers: { "X-Atlassian-Token": "no-check", "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: multipartPdf(filename, bytes, boundary),
  });
  if (!response.ok) throw new SourceError(response.status, `Attachment failed with ${response.status}`);
}

export interface PracticeIssueResult {
  keys: string[];
}

export async function createPracticeIssuesAsUser(projectKey: string, accountId: string, label: string): Promise<PracticeIssueResult> {
  const user = api.asUser();
  const typeBody = asRecord(await json(user, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`));
  const types = asArray(typeBody.issueTypes ?? typeBody.values).map(asRecord).filter((type) => type.subtask !== true);
  const typeId = asString((types.find((type) => asString(type.name) === "Task") ?? types[0])?.id);
  if (!typeId) throw new SourceError(400, `No work item type in ${projectKey}`);
  const summaries = ["Practice: write the onboarding checklist", "Practice: fix the login form label", "Practice: review the API notes"];
  const keys: string[] = [];
  for (const summary of summaries) {
    const created = asRecord(
      await json(user, route`/rest/api/3/issue`, {
        method: "POST",
        body: JSON.stringify({
          fields: { project: { key: projectKey }, issuetype: { id: typeId }, summary, labels: [label], assignee: { accountId } },
        }),
      }),
    );
    const key = asString(created.key);
    if (key) keys.push(key);
  }
  for (const key of keys.slice(0, 2)) {
    const body = asRecord(await json(user, route`/rest/api/3/issue/${key}/transitions`));
    const next = asArray(body.transitions)
      .map(asRecord)
      .find((transition) => asString(asRecord(asRecord(transition.to).statusCategory).key) !== "new");
    const id = next ? asString(next.id) : null;
    if (id) {
      await json(user, route`/rest/api/3/issue/${key}/transitions`, { method: "POST", body: JSON.stringify({ transition: { id } }) });
    }
  }
  const third = keys[2];
  if (third) {
    await json(user, route`/rest/api/3/issue/${third}/comment`, {
      method: "POST",
      body: JSON.stringify({ body: adfText("Started on this. Notes to follow.", null) }),
    });
  }
  return { keys };
}

export async function deleteLabelledIssuesAsUser(label: string): Promise<number> {
  const issues = await searchIssues(`labels = "${label}"`, 100);
  for (const issue of issues) {
    await json(api.asUser(), route`/rest/api/3/issue/${issue.key}`, { method: "DELETE", body: "" });
  }
  return issues.length;
}
