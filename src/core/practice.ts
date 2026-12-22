import { addDays, datesOfWeek, localMidnightUtc, mondayOf, zonedDate } from "./dates";
import { computeDays } from "./days";
import { eventId, toLine } from "./evidence";
import { signWeek } from "./signoff";
import type { EvidenceEvent, Line, Objective, Placement, Week } from "./types";

export const PRACTICE_TRAINEE_NAME = "Sample trainee";
export const PRACTICE_PROJECT = "SAMP";
export const PRACTICE_SPACE = "SAMPLE";
export const PRACTICE_WEEKS = 12;
export const PRACTICE_LABEL = "avouch-practice";

export interface PracticeViewer {
  accountId: string;
  displayName: string;
  timeZone: string;
}

export interface PracticeTerm {
  placement: Placement;
  weeks: Week[];
  objectives: Objective[];
}

const OBJECTIVES: [string, string][] = [
  ["D1", "Requirements and ticket writing"],
  ["D2", "Frontend development"],
  ["D3", "Backend services and APIs"],
  ["D4", "Testing and quality"],
  ["D5", "Code review and version control"],
  ["D6", "Documentation"],
  ["D7", "Deployment and operations"],
  ["D8", "Team ceremonies and communication"],
  ["D9", "Security and data protection"],
  ["D10", "Client support"],
];

const ISSUES: { title: string; objective: string }[] = [
  { title: "Checkout form validation", objective: "D2" },
  { title: "Order history API pagination", objective: "D3" },
  { title: "Unit tests for cart totals", objective: "D4" },
  { title: "Login page accessibility fixes", objective: "D2" },
  { title: "Webhook retry handling", objective: "D3" },
  { title: "Release notes for sprint review", objective: "D6" },
  { title: "Staging deploy checklist", objective: "D7" },
  { title: "Password reset email copy", objective: "D1" },
  { title: "Customer ticket triage", objective: "D10" },
  { title: "Rate limiting on public endpoints", objective: "D9" },
  { title: "Product search filters", objective: "D2" },
  { title: "Integration tests for payments", objective: "D4" },
];

const PAGES = ["Onboarding notes", "API style guide", "Sprint retrospective", "Runbook: staging deploy"];
const FLOW = ["To Do", "In Progress", "In Review", "Done"];

function seeded(seed: number): () => number {
  let state = seed % 2147483647 || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

function practiceEvents(weekIndex: number, date: string, dayIndex: number, viewer: PracticeViewer): EvidenceEvent[] {
  const random = seeded(weekIndex * 31 + dayIndex * 7 + 3);
  const midnight = Date.parse(localMidnightUtc(date, viewer.timeZone));
  const at = (hour: number, minute: number): string =>
    new Date(midnight + (hour * 60 + minute) * 60_000).toISOString();
  const issueNumber = (weekIndex * 3 + dayIndex) % ISSUES.length;
  const issue = ISSUES[issueNumber] ?? { title: "Practice task", objective: "D1" };
  const key = `${PRACTICE_PROJECT}-${issueNumber + 11}`;
  const step = (weekIndex + dayIndex) % 3;
  const base = {
    source: "jira" as const,
    recordedAt: null,
    objectKey: key,
    objectTitle: issue.title,
    container: PRACTICE_PROJECT,
    url: "",
    authorAccountId: `practice:${viewer.accountId}`,
    fromStatus: null,
    toStatus: null,
    seconds: null,
    version: null,
  };
  const events: EvidenceEvent[] = [
    {
      ...base,
      id: eventId("jira", key, "status-moved", `p${weekIndex}.${dayIndex}`),
      kind: "status-moved",
      at: at(9, 10 + Math.floor(random() * 40)),
      fromStatus: FLOW[step] ?? "To Do",
      toStatus: FLOW[step + 1] ?? "Done",
    },
    {
      ...base,
      id: eventId("jira", key, "worklog", `p${weekIndex}.${dayIndex}`),
      kind: "worklog",
      at: at(11, Math.floor(random() * 50)),
      seconds: (2 + Math.floor(random() * 4)) * 1800,
    },
  ];
  if (random() > 0.4) {
    events.push({
      ...base,
      id: eventId("jira", key, "comment", `p${weekIndex}.${dayIndex}`),
      kind: "comment",
      at: at(14, Math.floor(random() * 50)),
    });
  }
  if (dayIndex === 3) {
    const title = PAGES[weekIndex % PAGES.length] ?? "Team notes";
    events.push({
      ...base,
      source: "confluence",
      id: eventId("confluence", `page-${weekIndex}`, "page-edited", String(weekIndex + 1)),
      kind: "page-edited",
      at: at(15, 20),
      objectKey: `page-${weekIndex}`,
      objectTitle: title,
      container: PRACTICE_SPACE,
      version: weekIndex + 1,
    });
  }
  return events;
}

function objectiveFor(event: EvidenceEvent): string {
  if (event.source === "confluence") return "D6";
  return ISSUES.find((issue) => issue.title === event.objectTitle)?.objective ?? "D1";
}

export function practicePlacementId(viewerAccountId: string): string {
  return `practice-${viewerAccountId.replace(/[^a-zA-Z0-9]/g, "").slice(-24)}`;
}

export function buildPracticeTerm(viewer: PracticeViewer, now: string, ids: () => string): PracticeTerm {
  const today = zonedDate(now, viewer.timeZone);
  const start = addDays(mondayOf(today), -(PRACTICE_WEEKS - 1) * 7);
  const placementId = practicePlacementId(viewer.accountId);
  const holidayDate = addDays(start, 8 * 7);
  const placement: Placement = {
    id: placementId,
    practice: true,
    traineeAccountId: `practice-trainee:${viewer.accountId}`,
    traineeName: PRACTICE_TRAINEE_NAME,
    supervisorAccountId: viewer.accountId,
    supervisorName: viewer.displayName,
    coordinatorAccountId: viewer.accountId,
    coordinatorName: viewer.displayName,
    templateId: "siwes",
    startDate: start,
    endDate: addDays(start, PRACTICE_WEEKS * 7 - 3),
    workingDays: [1, 2, 3, 4, 5],
    timeZone: viewer.timeZone,
    jiraProjectKey: null,
    confluenceSpaceKey: null,
    confluenceParentPageId: null,
    placementIssueKey: null,
    department: "Software Engineering",
    trainingYear: "SIWES 2026",
    holidays: [{ date: holidayDate, name: "Public holiday" }],
    schoolWeekdays: [],
    submissionWindowDays: 14,
    amendmentWindowDays: 7,
    nudgeHour: 16,
    reminderGapHours: 48,
    chainHead: null,
    createdAt: now,
  };

  const objectives: Objective[] = OBJECTIVES.map(([code, title]) => ({
    id: `${placementId}-obj-${code}`,
    placementId,
    code,
    title,
    description: "",
    retired: false,
  }));

  const weeks: Week[] = [];
  let chainHead: string | null = null;
  for (let weekIndex = 1; weekIndex <= PRACTICE_WEEKS; weekIndex += 1) {
    const weekStart = addDays(start, (weekIndex - 1) * 7);
    const lines: Line[] = [];
    datesOfWeek(weekStart)
      .slice(0, 5)
      .forEach((date, dayIndex) => {
        if (date === holidayDate) return;
        if (weekIndex === 6 && dayIndex === 2) return;
        for (const event of practiceEvents(weekIndex, date, dayIndex, viewer)) {
          const line = toLine(event, viewer.timeZone);
          lines.push({ ...line, objectiveCodes: [objectiveFor(event)] });
        }
      });
    if (weekIndex === 4) {
      lines.push({
        id: `manual-${weekIndex}`,
        date: addDays(weekStart, 3),
        kind: "manual",
        text: "Shadowed the network engineer during the office cabling audit",
        originalText: null,
        hoursSeconds: 7200,
        hoursManual: true,
        objectiveCodes: ["D7"],
        evidence: [],
        eventIds: [],
        feed: "work",
        edited: true,
        vanished: false,
      });
    }
    const draft: Week = {
      id: ids(),
      placementId,
      practice: true,
      weekIndex,
      version: 1,
      weekStart,
      weekEnd: addDays(weekStart, 6),
      status: "submitted",
      templateId: "siwes",
      templateVersion: 1,
      lines: lines.sort((a, b) => a.date.localeCompare(b.date) || (a.evidence[0]?.at ?? "").localeCompare(b.evidence[0]?.at ?? "")),
      dayOverrides: {},
      excludedByDay: {},
      supervisorComment: "",
      returnComment: null,
      returnedBy: null,
      submittedAt:
        weekIndex === PRACTICE_WEEKS
          ? now
          : new Date(Date.parse(localMidnightUtc(addDays(weekStart, 4), viewer.timeZone)) + 15 * 3_600_000).toISOString(),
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
      gatheredAt: now,
      eventCount: lines.filter((line) => line.eventIds.length > 0).length,
      excludedCount: 0,
      updatedAt: now,
    };
    if (weekIndex === PRACTICE_WEEKS) {
      weeks.push(draft);
      continue;
    }
    const days = computeDays(weekStart, placement, draft.dayOverrides, draft.lines, draft.excludedByDay);
    const signedAt = new Date(Date.parse(draft.submittedAt ?? now) + 3_600_000).toISOString();
    const signed = signWeek(draft, days, {
      signerAccountId: viewer.accountId,
      signerName: viewer.displayName,
      signedAt,
      comment: weekIndex === 6 ? "Good week. Wednesday was the site induction day." : "Good progress this week.",
      prevHash: chainHead,
    });
    chainHead = signed.fingerprint;
    weeks.push(signed);
  }
  return { placement: { ...placement, chainHead }, weeks, objectives };
}
