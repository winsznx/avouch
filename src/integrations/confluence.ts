import api, { route } from "@forge/api";

import { asArray, asNumber, asRecord, asString, paddedJqlDate, pageVersionEvents, parseCqlResults } from "../core/parse";
import type { EvidenceEvent } from "../core/types";
import type { PickerOption } from "../shared/api";
import { SourceError } from "./jira";

type Requester = Pick<ReturnType<typeof api.asApp>, "requestConfluence">;

async function json(
  requester: Requester,
  path: ReturnType<typeof route>,
  init?: { method: string; body: string },
): Promise<unknown> {
  const response = await requester.requestConfluence(path, {
    method: init?.method ?? "GET",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: init?.body,
  });
  if (!response.ok) throw new SourceError(response.status, `Confluence ${response.status} on ${path.value}`);
  return response.json();
}

export async function gatherConfluence(accountId: string, siteUrl: string, from: string, to: string): Promise<EvidenceEvent[]> {
  const cql = `type = page AND contributor = currentUser() AND lastmodified >= "${paddedJqlDate(from, -1)}"`;
  const search = await json(api.asUser(), route`/wiki/rest/api/search?cql=${cql}&limit=50&expand=content.space`);
  const pages = parseCqlResults(search, siteUrl);
  const events: EvidenceEvent[] = [];
  for (const page of pages) {
    const versions = await json(api.asUser(), route`/wiki/api/v2/pages/${page.id}/versions?limit=50&sort=-modified-date`);
    events.push(...pageVersionEvents(page, versions, accountId, from, to));
  }
  return events;
}

export async function userCanOpenPage(id: string): Promise<boolean> {
  try {
    await json(api.asUser(), route`/wiki/api/v2/pages/${id}`);
    return true;
  } catch (error) {
    if (error instanceof SourceError && (error.status === 403 || error.status === 404)) return false;
    throw error;
  }
}

export async function listSpaces(): Promise<PickerOption[]> {
  const body = asRecord(await json(api.asUser(), route`/wiki/api/v2/spaces?limit=100&type=global`));
  return asArray(body.results)
    .map(asRecord)
    .map((space) => ({ key: asString(space.key) ?? "", name: asString(space.name) ?? "" }))
    .filter((space) => space.key !== "");
}

export async function confluenceAvailable(): Promise<boolean> {
  try {
    await json(api.asUser(), route`/wiki/api/v2/spaces?limit=1`);
    return true;
  } catch (error) {
    if (error instanceof SourceError) return false;
    throw error;
  }
}

async function spaceId(spaceKey: string): Promise<string> {
  const body = asRecord(await json(api.asApp(), route`/wiki/api/v2/spaces?keys=${spaceKey}`));
  const id = asString(asRecord(asArray(body.results)[0]).id);
  if (!id) throw new SourceError(404, `No space ${spaceKey}`);
  return id;
}

export async function createPageAsApp(spaceKey: string, parentId: string | null, title: string, html: string): Promise<string> {
  const body = asRecord(
    await json(api.asApp(), route`/wiki/api/v2/pages`, {
      method: "POST",
      body: JSON.stringify({
        spaceId: await spaceId(spaceKey),
        status: "current",
        title,
        parentId: parentId ?? undefined,
        body: { representation: "storage", value: html },
      }),
    }),
  );
  const id = asString(body.id);
  if (!id) throw new SourceError(500, "Confluence returned no page id");
  return id;
}

export async function updatePageAsApp(pageId: string, title: string, html: string): Promise<void> {
  const current = asRecord(await json(api.asApp(), route`/wiki/api/v2/pages/${pageId}`));
  const version = asNumber(asRecord(current.version).number) ?? 1;
  await json(api.asApp(), route`/wiki/api/v2/pages/${pageId}`, {
    method: "PUT",
    body: JSON.stringify({
      id: pageId,
      status: "current",
      title,
      body: { representation: "storage", value: html },
      version: { number: version + 1, message: "Amended in Avouch" },
    }),
  });
}
