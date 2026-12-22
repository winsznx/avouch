import { zonedDate } from "./dates";
import type { EvidenceEvent, EvidenceRef, EvidenceSource, Exclusions, Feed, Line } from "./types";

export type ExclusionReason = "project" | "space" | "item" | "event";

export interface ExclusionResult {
  included: EvidenceEvent[];
  excluded: { event: EvidenceEvent; by: ExclusionReason }[];
}

export interface SourceObject {
  source: EvidenceSource;
  key: string;
}

export function sourceObjectOf(ref: Pick<EvidenceRef, "id">): SourceObject | null {
  const [source, key] = ref.id.split(":");
  if (!key || (source !== "jira" && source !== "confluence")) return null;
  return { source, key };
}

export function eventId(
  source: EvidenceEvent["source"],
  objectKey: string,
  kind: EvidenceEvent["kind"],
  sourceEventId: string,
): string {
  return `${source}:${objectKey}:${kind}:${sourceEventId}`;
}

export function emptyExclusions(accountId: string): Exclusions {
  return { accountId, projects: [], spaces: [], items: [], events: [] };
}

export function exclusionReason(event: EvidenceEvent, exclusions: Exclusions): ExclusionReason | null {
  if (exclusions.events.includes(event.id)) return "event";
  if (exclusions.items.includes(event.objectKey)) return "item";
  if (event.source === "confluence") {
    if (exclusions.spaces.includes(event.container)) return "space";
  } else if (exclusions.projects.includes(event.container)) {
    return "project";
  }
  return null;
}

export function applyExclusions(events: EvidenceEvent[], exclusions: Exclusions): ExclusionResult {
  const result: ExclusionResult = { included: [], excluded: [] };
  for (const event of events) {
    const by = exclusionReason(event, exclusions);
    if (by) result.excluded.push({ event, by });
    else result.included.push(event);
  }
  return result;
}

export function dedupeEvents(events: EvidenceEvent[]): EvidenceEvent[] {
  const byId = new Map<string, EvidenceEvent>();
  for (const event of events) {
    const existing = byId.get(event.id);
    if (!existing || (existing.source === "graph" && event.source !== "graph")) byId.set(event.id, event);
  }
  return [...byId.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function lineText(event: EvidenceEvent): string {
  const subject = `${event.objectKey} ${event.objectTitle}`.trim();
  switch (event.kind) {
    case "issue-created":
      return `Created ${subject}`;
    case "status-moved":
      return `Moved ${subject} from ${event.fromStatus ?? "?"} to ${event.toStatus ?? "?"}`;
    case "comment":
      return `Commented on ${subject}`;
    case "worklog":
      return `Worked on ${subject}`;
    case "page-created":
      return `Created page "${event.objectTitle}" in ${event.container}`;
    case "page-edited":
      return `Edited page "${event.objectTitle}" in ${event.container}`;
  }
}

export function evidenceTitle(event: EvidenceEvent): string {
  switch (event.kind) {
    case "issue-created":
      return `${event.objectKey} created`;
    case "status-moved":
      return `${event.objectKey} moved ${event.fromStatus ?? "?"} to ${event.toStatus ?? "?"}`;
    case "comment":
      return `${event.objectKey} commented`;
    case "worklog":
      return `${event.objectKey} logged ${formatDuration(event.seconds ?? 0)}`;
    case "page-created":
      return `${event.objectTitle} created`;
    case "page-edited":
      return `${event.objectTitle} edited (v${event.version ?? "?"})`;
  }
}

export function toRef(event: EvidenceEvent): EvidenceRef {
  return { id: event.id, source: event.source, url: event.url, at: event.at, title: evidenceTitle(event) };
}

export function lineIdFor(eventIdValue: string): string {
  return `line:${eventIdValue}`;
}

export function toLine(event: EvidenceEvent, timeZone: string, feed: Feed = "work"): Line {
  return {
    id: lineIdFor(event.id),
    date: zonedDate(event.at, timeZone),
    kind: "evidence",
    text: lineText(event),
    originalText: null,
    hoursSeconds: event.kind === "worklog" ? event.seconds : null,
    hoursManual: false,
    objectiveCodes: [],
    evidence: [toRef(event)],
    eventIds: [event.id],
    feed,
    edited: false,
    vanished: false,
  };
}

export function toLines(events: EvidenceEvent[], timeZone: string): Line[] {
  return dedupeEvents(events).map((event) => toLine(event, timeZone));
}

export interface ReconcileResult {
  lines: Line[];
  added: number;
  vanished: number;
}

export function reconcile(
  existing: Line[],
  included: EvidenceEvent[],
  excludedIds: ReadonlySet<string>,
  timeZone: string,
): ReconcileResult {
  const events = dedupeEvents(included);
  const byId = new Map(events.map((event) => [event.id, event]));
  const known = new Set<string>();
  const lines: Line[] = [];
  let vanished = 0;

  for (const line of existing) {
    if (line.kind === "manual" && line.eventIds.length === 0) {
      lines.push(line);
      continue;
    }
    const keptIds = line.eventIds.filter((id) => !excludedIds.has(id));
    if (keptIds.length === 0 && line.eventIds.length > 0) continue;
    keptIds.forEach((id) => known.add(id));
    const live = keptIds.map((id) => byId.get(id)).filter((event): event is EvidenceEvent => event !== undefined);
    const isVanished = live.length === 0;
    if (isVanished && !line.vanished) vanished += 1;

    const single = live.length === 1 && keptIds.length === 1 ? live[0] : undefined;
    if (single && !line.edited && line.kind === "evidence") {
      lines.push({ ...toLine(single, timeZone, line.feed), id: line.id, objectiveCodes: line.objectiveCodes });
      continue;
    }
    lines.push({
      ...line,
      eventIds: keptIds,
      evidence: line.evidence.filter((ref) => !excludedIds.has(ref.id)),
      vanished: isVanished,
    });
  }

  let added = 0;
  for (const event of events) {
    if (known.has(event.id) || excludedIds.has(event.id)) continue;
    lines.push(toLine(event, timeZone));
    added += 1;
  }

  return { lines: sortLines(lines), added, vanished };
}

export function sortLines(lines: Line[]): Line[] {
  const firstAt = (line: Line): string => line.evidence[0]?.at ?? `${line.date}T23:59:59.999Z`;
  return [...lines].sort((a, b) => a.date.localeCompare(b.date) || firstAt(a).localeCompare(firstAt(b)));
}

export function mergeLines(lines: Line[], ids: string[]): Line[] {
  const chosen = ids
    .map((id) => lines.find((line) => line.id === id))
    .filter((line): line is Line => line !== undefined);
  const [first, ...rest] = chosen;
  if (!first || rest.length === 0) throw new Error("Pick two or more lines to merge.");
  if (rest.some((line) => line.date !== first.date)) throw new Error("Only lines from the same day can be merged.");

  const hours = chosen.map((line) => line.hoursSeconds).filter((value): value is number => value !== null);
  const merged: Line = {
    ...first,
    kind: chosen.some((line) => line.kind === "reworded")
      ? "reworded"
      : chosen.some((line) => line.eventIds.length > 0)
        ? "evidence"
        : "manual",
    hoursSeconds: hours.length > 0 ? hours.reduce((sum, value) => sum + value, 0) : null,
    hoursManual: chosen.some((line) => line.hoursManual),
    objectiveCodes: [...new Set(chosen.flatMap((line) => line.objectiveCodes))],
    evidence: chosen.flatMap((line) => line.evidence),
    eventIds: chosen.flatMap((line) => line.eventIds),
    originalText: first.originalText ?? (rest.length > 0 ? chosen.map((line) => line.text).join(" / ") : null),
    edited: true,
    vanished: chosen.every((line) => line.vanished),
  };
  const removed = new Set(rest.map((line) => line.id));
  return lines.filter((line) => !removed.has(line.id)).map((line) => (line.id === first.id ? merged : line));
}
