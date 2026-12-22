import type { Template } from "../core/template";
import type { Day, Line } from "../core/types";
import type { PrintableWeek } from "../shared/api";

const WEEK_START = "2026-02-02";

function line(id: string, date: string, text: string, hoursSeconds: number | null, kind: Line["kind"] = "evidence"): Line {
  return {
    id,
    date,
    kind,
    text,
    originalText: null,
    hoursSeconds,
    hoursManual: kind === "manual" && hoursSeconds !== null,
    objectiveCodes: [],
    evidence: [],
    eventIds: kind === "manual" ? [] : [id],
    feed: "work",
    edited: false,
    vanished: false,
  };
}

const DAYS: Day[] = [
  { date: "2026-02-02", type: "worked", blankReason: null },
  { date: "2026-02-03", type: "worked", blankReason: null },
  { date: "2026-02-04", type: "blank", blankReason: "No recorded activity on Wednesday 4 February." },
  { date: "2026-02-05", type: "worked", blankReason: null },
  { date: "2026-02-06", type: "worked", blankReason: null },
];

const LINES: Line[] = [
  line("l1", "2026-02-02", "Created AV-10 Checkout form layout", null),
  line("l2", "2026-02-02", "Logged 2h on AV-10 Checkout form layout", 7200),
  line("l3", "2026-02-03", "Moved AV-12 Checkout form validation from In Progress to Done", null),
  line("l4", "2026-02-05", "Edited the Confluence page Release checklist", null),
  line("l5", "2026-02-06", "Shadowed the support desk for the morning", 10800, "manual"),
];

export function sampleWeek(template: Template): PrintableWeek {
  return {
    week: {
      id: "sample-week",
      placementId: "sample-placement",
      practice: true,
      weekIndex: 1,
      version: 1,
      weekStart: WEEK_START,
      weekEnd: "2026-02-08",
      status: "draft",
      templateId: template.id,
      templateVersion: template.version,
      lines: LINES,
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
      reopenReason: null,
      supersededBy: null,
      reviewIssueKey: null,
      confluencePageId: null,
      gatheredAt: null,
      eventCount: 4,
      excludedCount: 0,
      updatedAt: "2026-02-06T17:00:00.000Z",
      signedDays: null,
    },
    days: DAYS,
    placement: {
      id: "sample-placement",
      practice: true,
      traineeAccountId: "sample-trainee",
      traineeName: "Sample trainee",
      supervisorAccountId: "sample-supervisor",
      supervisorName: "Sample supervisor",
      coordinatorAccountId: null,
      coordinatorName: null,
      templateId: template.id,
      startDate: WEEK_START,
      endDate: "2026-04-26",
      timeZone: "Africa/Lagos",
      workingDays: [1, 2, 3, 4, 5],
      confluenceEnabled: true,
      jiraProjectKey: "SAMP",
      confluenceSpaceKey: "SAMPLE",
      department: "Software engineering",
      trainingYear: "2026",
      weekCount: 12,
    },
    template,
    objectives: [],
    visitComment: null,
    verifyUrl: null,
  };
}
