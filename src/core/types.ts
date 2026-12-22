export type WeekStatus = "draft" | "submitted" | "returned" | "signed" | "locked" | "closed";
export type LineKind = "evidence" | "manual" | "reworded";
export type OffDayType = "leave" | "sick" | "holiday" | "school" | "rest";
export type DayType = "worked" | "blank" | OffDayType;
export type Feed = "work" | "instruction" | "school" | "offJob";
export type Role = "trainee" | "supervisor" | "coordinator";
export type EvidenceSource = "jira" | "confluence" | "graph";
export type TemplateId = "siwes" | "ihk" | "offjob" | string;

export type EventKind =
  | "issue-created"
  | "status-moved"
  | "comment"
  | "worklog"
  | "page-created"
  | "page-edited";

export interface EvidenceEvent {
  id: string;
  source: EvidenceSource;
  kind: EventKind;
  at: string;
  recordedAt: string | null;
  objectKey: string;
  objectTitle: string;
  container: string;
  url: string;
  authorAccountId: string;
  fromStatus: string | null;
  toStatus: string | null;
  seconds: number | null;
  version: number | null;
}

export interface EvidenceRef {
  id: string;
  source: EvidenceSource;
  url: string;
  at: string;
  title: string;
}

export interface Line {
  id: string;
  date: string;
  kind: LineKind;
  text: string;
  originalText: string | null;
  hoursSeconds: number | null;
  hoursManual: boolean;
  objectiveCodes: string[];
  evidence: EvidenceRef[];
  eventIds: string[];
  feed: Feed;
  edited: boolean;
  vanished: boolean;
}

export interface Day {
  date: string;
  type: DayType;
  blankReason: string | null;
}

export interface Holiday {
  date: string;
  name: string;
}

export interface Placement {
  id: string;
  practice: boolean;
  traineeAccountId: string;
  traineeName: string;
  supervisorAccountId: string;
  supervisorName: string;
  coordinatorAccountId: string | null;
  coordinatorName: string | null;
  templateId: TemplateId;
  startDate: string;
  endDate: string;
  workingDays: number[];
  timeZone: string;
  jiraProjectKey: string | null;
  confluenceSpaceKey: string | null;
  confluenceParentPageId: string | null;
  placementIssueKey: string | null;
  department: string;
  trainingYear: string;
  holidays: Holiday[];
  schoolWeekdays: number[];
  submissionWindowDays: number;
  amendmentWindowDays: number;
  nudgeHour: number;
  reminderGapHours: number;
  chainHead: string | null;
  createdAt: string;
}

export interface Week {
  id: string;
  placementId: string;
  practice: boolean;
  weekIndex: number;
  version: number;
  weekStart: string;
  weekEnd: string;
  status: WeekStatus;
  templateId: TemplateId;
  templateVersion: number;
  lines: Line[];
  dayOverrides: Record<string, OffDayType>;
  excludedByDay: Record<string, number>;
  supervisorComment: string;
  returnComment: string | null;
  returnedBy: string | null;
  submittedAt: string | null;
  signedAt: string | null;
  signerAccountId: string | null;
  signerName: string | null;
  fingerprint: string | null;
  prevHash: string | null;
  code: string | null;
  signedDays: Day[] | null;
  reopenReason: string | null;
  supersededBy: string | null;
  reviewIssueKey: string | null;
  confluencePageId: string | null;
  gatheredAt: string | null;
  eventCount: number;
  excludedCount: number;
  updatedAt: string;
}

export interface SignedRecord {
  placementId: string;
  weekIndex: number;
  version: number;
  weekStart: string;
  weekEnd: string;
  templateId: string;
  templateVersion: number;
  days: { date: string; type: DayType; blankReason: string | null }[];
  lines: {
    id: string;
    date: string;
    kind: LineKind;
    text: string;
    originalText: string | null;
    hoursSeconds: number | null;
    objectiveCodes: string[];
    evidence: EvidenceRef[];
  }[];
  supervisorComment: string;
  signerAccountId: string;
  signedAt: string;
  prevHash: string | null;
}

export interface Exclusions {
  accountId: string;
  projects: string[];
  spaces: string[];
  items: string[];
  events: string[];
}

export interface Objective {
  id: string;
  placementId: string;
  code: string;
  title: string;
  description: string;
  retired: boolean;
}

export interface VisitRecord {
  id: string;
  placementId: string;
  date: string;
  comment: string;
  assessment: string;
  visitorAccountId: string;
  visitorName: string;
  createdAt: string;
}

export interface Proposal {
  id: string;
  weekId: string;
  lineId: string | null;
  date: string;
  text: string;
  eventIds: string[];
  evidence: EvidenceRef[];
  hoursSeconds: number | null;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
}

export type ReportStatus = "draft" | "submitted" | "attested" | "returned";

export interface Report {
  id: string;
  placementId: string;
  status: ReportStatus;
  summary: string;
  skills: string;
  tools: string;
  returnComment: string | null;
  attestedAt: string | null;
  attestedBy: string | null;
  fingerprint: string | null;
  chainHead: string | null;
  updatedAt: string;
}
