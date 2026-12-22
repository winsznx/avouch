import type { EvidenceEvent, Placement, Week } from "../src/core/types";

export const SITE = "https://example.atlassian.net";
export const ME = "acc-trainee";

export function placementFixture(overrides: Partial<Placement> = {}): Placement {
  return {
    id: "pl-1",
    practice: false,
    traineeAccountId: ME,
    traineeName: "Ada Trainee",
    supervisorAccountId: "acc-super",
    supervisorName: "Ngozi Supervisor",
    coordinatorAccountId: null,
    coordinatorName: null,
    templateId: "siwes",
    startDate: "2025-02-03",
    endDate: "2025-04-25",
    workingDays: [1, 2, 3, 4, 5],
    timeZone: "Africa/Lagos",
    jiraProjectKey: "AV",
    confluenceSpaceKey: null,
    confluenceParentPageId: null,
    placementIssueKey: "AV-1",
    department: "Engineering",
    trainingYear: "2025",
    holidays: [],
    schoolWeekdays: [],
    submissionWindowDays: 14,
    amendmentWindowDays: 7,
    nudgeHour: 16,
    reminderGapHours: 48,
    chainHead: null,
    createdAt: "2025-02-01T00:00:00.000Z",
    ...overrides,
  };
}

export function weekFixture(overrides: Partial<Week> = {}): Week {
  return {
    id: "wk-1",
    placementId: "pl-1",
    practice: false,
    weekIndex: 1,
    version: 1,
    weekStart: "2025-02-03",
    weekEnd: "2025-02-09",
    status: "draft",
    templateId: "siwes",
    templateVersion: 1,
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
    updatedAt: "2025-02-03T00:00:00.000Z",
    ...overrides,
  };
}

export function eventFixture(overrides: Partial<EvidenceEvent> & Pick<EvidenceEvent, "id" | "kind" | "at">): EvidenceEvent {
  return {
    source: "jira",
    recordedAt: null,
    objectKey: "AV-12",
    objectTitle: "Checkout form validation",
    container: "AV",
    url: `${SITE}/browse/AV-12`,
    authorAccountId: ME,
    fromStatus: null,
    toStatus: null,
    seconds: null,
    version: null,
    ...overrides,
  };
}
