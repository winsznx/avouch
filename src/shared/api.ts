import type {
  Day,
  EvidenceEvent,
  EvidenceSource,
  Exclusions,
  Feed,
  Objective,
  OffDayType,
  Proposal,
  Report,
  Role,
  Week,
  VisitRecord,
} from "../core/types";
import type { Template } from "../core/template";

export type WeekLabel =
  | "Draft"
  | "Submitted"
  | "Returned"
  | "Signed"
  | "Locked"
  | "Late"
  | "Missing"
  | "Leave"
  | "Upcoming"
  | "Not started";

export type VerifyVerdict = "match" | "mismatch" | "unknown" | "superseded" | "rateLimited";

export interface PlacementSummary {
  id: string;
  practice: boolean;
  traineeAccountId: string;
  traineeName: string;
  supervisorAccountId: string;
  supervisorName: string;
  coordinatorAccountId: string | null;
  coordinatorName: string | null;
  templateId: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  workingDays: number[];
  confluenceEnabled: boolean;
  jiraProjectKey: string | null;
  confluenceSpaceKey: string | null;
  department: string;
  trainingYear: string;
  weekCount: number;
}

export interface ViewerContext {
  accountId: string;
  displayName: string;
  timeZone: string;
  isSiteAdmin: boolean;
  isCoordinator: boolean;
  traineeOf: PlacementSummary[];
  supervisorOf: PlacementSummary[];
  coordinatorOf: PlacementSummary[];
  practicePlacementId: string | null;
  confluenceAvailable: boolean;
}

export interface WeekCell {
  weekIndex: number;
  weekStart: string;
  weekEnd: string;
  weekId: string | null;
  label: WeekLabel;
}

export type ThisWeekAction = "build" | "continue" | "fix" | "view" | "closed" | "waiting" | "none";

export interface HomeView {
  placement: PlacementSummary | null;
  thisWeek: (WeekCell & { action: ThisWeekAction }) | null;
  strip: WeekCell[];
  counters: {
    weeksSigned: number;
    weeksWaiting: number;
    hoursSeconds: number;
    objectivesEvidenced: number;
    objectivesTotal: number;
  };
  ended: boolean;
  hasSigned: boolean;
}

export interface WeekView {
  week: Week;
  days: Day[];
  placement: PlacementSummary;
  template: Template;
  proposals: Proposal[];
  objectives: Objective[];
  viewerRole: Role;
  readOnly: boolean;
  readOnlyReason: string | null;
  notice: string | null;
  sourceErrors: EvidenceSource[];
}

export interface EvidenceRow {
  event: EvidenceEvent;
  included: boolean;
  excludedBy: "project" | "space" | "item" | "event" | null;
}

export interface EvidenceView {
  weekId: string;
  rows: EvidenceRow[];
  found: number;
  excluded: number;
  inWeek: number;
  sourceErrors: EvidenceSource[];
}

export interface ReviewSummary {
  lines: number;
  fromEvidence: number;
  manual: number;
  hoursSeconds: number;
  blankDays: { date: string; reason: string }[];
}

export interface ReviewView {
  week: Week;
  days: Day[];
  placement: PlacementSummary;
  template: Template;
  summary: ReviewSummary;
  objectives: Objective[];
  canSign: boolean;
  canReturn: boolean;
  canReopen: boolean;
  notice: string | null;
  outOfReach: string[];
}

export interface InboxRow {
  weekId: string;
  placementId: string;
  traineeName: string;
  weekIndex: number;
  weekStart: string;
  weekEnd: string;
  lines: number;
  hoursSeconds: number;
  evidenceShare: number;
  waitingSince: string | null;
  status: Week["status"];
  practice: boolean;
}

export interface InboxView {
  waiting: InboxRow[];
  returned: InboxRow[];
  signed: InboxRow[];
  closed: InboxRow[];
}

export interface CoverageView {
  placement: PlacementSummary;
  objectiveLabel: string;
  objectives: Objective[];
  weeks: { weekIndex: number; weekId: string | null }[];
  cells: { objectiveId: string; weekIndex: number; state: "signed" | "draft" }[];
  evidenced: number;
  total: number;
  canEdit: boolean;
}

export interface CohortRow {
  placementId: string;
  practice: boolean;
  traineeName: string;
  supervisorName: string;
  weeksSigned: number;
  late: number;
  missing: number;
  waiting: number;
  evidenceShare: number;
  eventsPerWorkingDay: number;
  hoursSeconds: number;
  objectivesEvidenced: number;
  objectivesTotal: number;
  lastSigned: string | null;
  codes: string[];
}

export interface TermView {
  placement: PlacementSummary;
  strip: WeekCell[];
  visits: VisitRecord[];
}

export interface PrintableWeek {
  week: Week;
  days: Day[];
  placement: PlacementSummary;
  template: Template;
  objectives: Objective[];
  visitComment: string | null;
  verifyUrl: string | null;
}

export interface ReportView {
  placement: PlacementSummary;
  report: Report;
  signedWeeks: number;
  unsignedWeeks: number;
  digest: { weekIndex: number; weekStart: string; weekEnd: string; lines: string[] }[];
  projects: string[];
  spaces: string[];
  coverage: { code: string; title: string; evidenced: boolean; retired: boolean }[];
  hoursSeconds: number;
  absence: Record<OffDayType | "blank", number>;
  visits: VisitRecord[];
  chainHead: string | null;
  viewerRole: Role;
}

export interface VerifyResult {
  verdict: VerifyVerdict;
  traineeName: string | null;
  weekIndex: number | null;
  weekStart: string | null;
  weekEnd: string | null;
  signerName: string | null;
  signerRole: string | null;
  signedAt: string | null;
  version: number | null;
  fingerprint: string | null;
  chainPosition: number | null;
  chainLength: number | null;
  chainIntact: boolean | null;
  practice: boolean;
}

export interface PersonOption {
  accountId: string;
  displayName: string;
}

export interface PickerOption {
  key: string;
  name: string;
}

export interface StartPlacementInput {
  traineeAccountId: string | null;
  supervisorAccountId: string;
  coordinatorAccountId: string | null;
  templateId: string;
  startDate: string;
  endDate: string;
  workingDays: number[];
  timeZone: string;
  jiraProjectKey: string | null;
  confluenceSpaceKey: string | null;
  department: string;
  trainingYear: string;
}

export interface SettingsInput {
  placementId: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  workingDays: number[];
  holidays: { date: string; name: string }[];
  schoolWeekdays: number[];
  templateId: string;
  jiraProjectKey: string | null;
  confluenceSpaceKey: string | null;
  submissionWindowDays: number;
  amendmentWindowDays: number;
  nudgeHour: number;
  reminderGapHours: number;
  supervisorAccountId: string;
  coordinatorAccountId: string | null;
}

export interface IssuePanelView {
  weekId: string;
  traineeName: string;
  weekIndex: number;
  weekStart: string;
  weekEnd: string;
  status: Week["status"];
  summaryText: string;
  code: string | null;
  practice: boolean;
}

export interface Ok {
  ok: true;
}

export interface Api {
  getViewer: { req: Record<string, never>; res: ViewerContext };
  searchUsers: { req: { query: string }; res: PersonOption[] };
  listProjects: { req: Record<string, never>; res: PickerOption[] };
  listSpaces: { req: Record<string, never>; res: PickerOption[] };
  suggestSupervisor: { req: Record<string, never>; res: PersonOption | null };
  startPlacement: { req: StartPlacementInput; res: PlacementSummary };

  loadPractice: { req: Record<string, never>; res: { placementId: string; weekId: string } };
  removePractice: { req: { deleteIssues: boolean }; res: { removedRows: number; removedIssues: number } };
  buildOwnWeek: { req: Record<string, never>; res: { weekId: string } };
  createPracticeItems: { req: { weekId: string; projectKey: string }; res: WeekView };

  getHome: { req: { placementId: string | null }; res: HomeView };
  buildWeek: { req: { placementId: string; weekIndex: number }; res: { weekId: string } };
  getWeek: { req: { weekId: string }; res: WeekView };
  refreshWeek: { req: { weekId: string }; res: WeekView };
  editLine: {
    req: { weekId: string; lineId: string; text: string; hoursSeconds: number | null };
    res: WeekView;
  };
  tagLine: { req: { weekId: string; lineId: string; objectiveCodes: string[] }; res: WeekView };
  setLineFeed: { req: { weekId: string; lineId: string; feed: Feed }; res: WeekView };
  revertLine: { req: { weekId: string; lineId: string }; res: WeekView };
  excludeLine: { req: { weekId: string; lineId: string }; res: WeekView };
  removeLine: { req: { weekId: string; lineId: string }; res: WeekView };
  mergeLines: { req: { weekId: string; lineIds: string[] }; res: WeekView };
  addManualLine: {
    req: { weekId: string; date: string; text: string; hoursSeconds: number | null; feed: Feed };
    res: WeekView;
  };
  setDayType: { req: { weekId: string; date: string; type: OffDayType | null }; res: WeekView };
  submitWeek: { req: { weekId: string }; res: WeekView };
  withdrawWeek: { req: { weekId: string }; res: WeekView };
  requestAmendment: { req: { weekId: string }; res: { weekId: string } };
  decideProposal: { req: { proposalId: string; accept: boolean }; res: WeekView };

  getEvidence: { req: { weekId: string }; res: EvidenceView };
  setEventIncluded: { req: { weekId: string; eventId: string; included: boolean }; res: EvidenceView };
  getExclusions: { req: Record<string, never>; res: Exclusions };
  saveExclusions: { req: { projects: string[]; spaces: string[]; items: string[] }; res: Exclusions };

  getCoverage: { req: { placementId: string }; res: CoverageView };
  saveObjectives: {
    req: { placementId: string; objectives: { id: string | null; code: string; title: string; description: string }[] };
    res: CoverageView;
  };

  getInbox: { req: Record<string, never>; res: InboxView };
  getReviewWeek: { req: { weekId: string }; res: ReviewView };
  signWeek: { req: { weekId: string; comment: string }; res: ReviewView & { code: string } };
  returnWeek: { req: { weekId: string; comment: string }; res: ReviewView };
  reopenWeek: { req: { weekId: string; reason: string }; res: ReviewView };

  getCohort: { req: Record<string, never>; res: CohortRow[] };
  getTerm: { req: { placementId: string }; res: TermView };
  addVisit: {
    req: { placementId: string; date: string; comment: string; assessment: string };
    res: TermView;
  };
  exportCsv: { req: Record<string, never>; res: { csv: string; missingTrainees: number } };
  getPrintableWeeks: { req: { placementId: string; signedOnly: boolean }; res: PrintableWeek[] };
  getPrintableWeek: { req: { weekId: string }; res: PrintableWeek };

  getReport: { req: { placementId: string }; res: ReportView };
  saveReport: { req: { placementId: string; summary: string; skills: string; tools: string }; res: ReportView };
  submitReport: { req: { placementId: string }; res: ReportView };
  attestReport: { req: { placementId: string }; res: ReportView };
  returnReport: { req: { placementId: string; comment: string }; res: ReportView };

  getIssuePanel: { req: { issueKey: string }; res: IssuePanelView | null };
  verifyCode: { req: { code: string }; res: VerifyResult };
  getVerifyUrl: { req: Record<string, never>; res: { url: string | null } };

  listTemplates: { req: Record<string, never>; res: Template[] };
  saveTemplate: { req: { template: Template }; res: Template[] };
  duplicateTemplate: { req: { templateId: string }; res: Template[] };

  getSettings: { req: { placementId: string }; res: PlacementSummary & SettingsInput };
  saveSettings: { req: SettingsInput; res: PlacementSummary & SettingsInput };
  deletePlacement: { req: { placementId: string; confirmName: string }; res: Ok };
  exportLogbook: { req: { placementId: string }; res: { json: string } };
  integrityDrill: { req: { placementId: string; restore: boolean }; res: { weekId: string; code: string; tampered: boolean } };
}

export type ApiName = keyof Api;
export type ApiReq<K extends ApiName> = Api[K]["req"];
export type ApiRes<K extends ApiName> = Api[K]["res"];
