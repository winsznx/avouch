import Resolver from "@forge/resolver";

import { asRecord } from "../core/parse";
import type { ApiName, ApiReq, ApiRes } from "../shared/api";
import { listSpaces } from "../integrations/confluence";
import { listProjects, searchUsers } from "../integrations/jira";
import { addVisit, exportCsv, getCohort, getCoverage, getPrintableWeeks, getTerm, saveObjectives } from "./cohort";
import { type Caller, UserError, callerFrom, mustPropagate, requireId } from "./context";
import {
  buildOwnWeek,
  createPracticeItems,
  deletePlacement,
  exportLogbook,
  getHome,
  getSettings,
  getViewer,
  integrityDrill,
  loadPractice,
  removePractice,
  saveSettings,
  startPlacement,
  suggestSupervisor,
} from "./placement";
import { attestReport, getReport, returnReport, saveReport, submitReport } from "./report";
import { getInbox, getIssuePanel, getReviewWeek, printableWeek, reopenWeek, returnWeek, signWeek, verifyBaseUrl } from "./review";
import { duplicateTemplate, listTemplates, saveTemplate } from "./templates";
import { verifyCode } from "./verify";
import {
  addManualLine,
  buildWeek,
  decideProposal,
  editLine,
  evidenceView,
  excludeLine,
  exclusionsOf,
  getWeek,
  mergeWeekLines,
  refreshWeek,
  removeLine,
  requestAmendment,
  revertLine,
  saveExclusions,
  setDayType,
  setEventIncluded,
  setLineFeed,
  submitWeek,
  tagLine,
  withdrawWeek,
} from "./week";

type Handler<K extends ApiName> = (caller: Caller, req: ApiReq<K>) => Promise<ApiRes<K>>;
type Handlers = { [K in ApiName]: Handler<K> };

const handlers: Handlers = {
  getViewer: (caller) => getViewer(caller),
  searchUsers: async (_caller, req) => (typeof req.query === "string" && req.query.trim().length >= 2 ? searchUsers(req.query.trim()) : []),
  listProjects: () => listProjects(),
  listSpaces: () => listSpaces().catch(() => []),
  suggestSupervisor: (caller) => suggestSupervisor(caller),
  startPlacement: (caller, req) => startPlacement(caller, req),

  loadPractice: (caller) => loadPractice(caller),
  removePractice: (caller, req) => removePractice(caller, req.deleteIssues === true),
  buildOwnWeek: (caller) => buildOwnWeek(caller),
  createPracticeItems: (caller, req) => createPracticeItems(caller, requireId(req.weekId), req.projectKey),

  getHome: (caller, req) => getHome(caller, typeof req.placementId === "string" ? req.placementId : null),
  buildWeek: (caller, req) => buildWeek(caller, requireId(req.placementId), req.weekIndex),
  getWeek: (caller, req) => getWeek(caller, requireId(req.weekId)),
  refreshWeek: (caller, req) => refreshWeek(caller, requireId(req.weekId)),
  editLine: (caller, req) => editLine(caller, requireId(req.weekId), requireId(req.lineId), req.text, req.hoursSeconds),
  tagLine: (caller, req) => tagLine(caller, requireId(req.weekId), requireId(req.lineId), req.objectiveCodes),
  setLineFeed: (caller, req) => setLineFeed(caller, requireId(req.weekId), requireId(req.lineId), req.feed),
  revertLine: (caller, req) => revertLine(caller, requireId(req.weekId), requireId(req.lineId)),
  excludeLine: (caller, req) => excludeLine(caller, requireId(req.weekId), requireId(req.lineId)),
  removeLine: (caller, req) => removeLine(caller, requireId(req.weekId), requireId(req.lineId)),
  mergeLines: (caller, req) => mergeWeekLines(caller, requireId(req.weekId), req.lineIds),
  addManualLine: (caller, req) => addManualLine(caller, requireId(req.weekId), req.date, req.text, req.hoursSeconds, req.feed),
  setDayType: (caller, req) => setDayType(caller, requireId(req.weekId), req.date, req.type),
  submitWeek: (caller, req) => submitWeek(caller, requireId(req.weekId)),
  withdrawWeek: (caller, req) => withdrawWeek(caller, requireId(req.weekId)),
  requestAmendment: (caller, req) => requestAmendment(caller, requireId(req.weekId)),
  decideProposal: (caller, req) => decideProposal(caller, requireId(req.proposalId), req.accept === true),

  getEvidence: (caller, req) => evidenceView(caller, requireId(req.weekId)),
  setEventIncluded: (caller, req) => setEventIncluded(caller, requireId(req.weekId), requireId(req.eventId), req.included === true),
  getExclusions: (caller) => exclusionsOf(caller.accountId),
  saveExclusions: (caller, req) => saveExclusions(caller, req.projects, req.spaces, req.items),

  getCoverage: (caller, req) => getCoverage(caller, requireId(req.placementId)),
  saveObjectives: (caller, req) => saveObjectives(caller, requireId(req.placementId), req.objectives),

  getInbox: (caller) => getInbox(caller),
  getReviewWeek: (caller, req) => getReviewWeek(caller, requireId(req.weekId)),
  signWeek: (caller, req) => signWeek(caller, requireId(req.weekId), req.comment),
  returnWeek: (caller, req) => returnWeek(caller, requireId(req.weekId), req.comment),
  reopenWeek: (caller, req) => reopenWeek(caller, requireId(req.weekId), req.reason),

  getCohort: (caller) => getCohort(caller),
  getTerm: (caller, req) => getTerm(caller, requireId(req.placementId)),
  addVisit: (caller, req) => addVisit(caller, requireId(req.placementId), req.date, req.comment, req.assessment),
  exportCsv: (caller) => exportCsv(caller),
  getPrintableWeeks: (caller, req) => getPrintableWeeks(caller, requireId(req.placementId), req.signedOnly === true),
  getPrintableWeek: (caller, req) => printableWeek(caller, requireId(req.weekId)),

  getReport: (caller, req) => getReport(caller, requireId(req.placementId)),
  saveReport: (caller, req) => saveReport(caller, requireId(req.placementId), req.summary, req.skills, req.tools),
  submitReport: (caller, req) => submitReport(caller, requireId(req.placementId)),
  attestReport: (caller, req) => attestReport(caller, requireId(req.placementId)),
  returnReport: (caller, req) => returnReport(caller, requireId(req.placementId), req.comment),

  getIssuePanel: (caller, req) => getIssuePanel(caller, requireId(req.issueKey)),
  verifyCode: (caller, req) => verifyCode(req.code, caller.accountId),
  getVerifyUrl: async () => ({ url: await verifyBaseUrl() }),

  listTemplates: () => listTemplates(),
  saveTemplate: (caller, req) => saveTemplate(caller, req.template),
  duplicateTemplate: (caller, req) => duplicateTemplate(caller, requireId(req.templateId)),

  getSettings: (caller, req) => getSettings(caller, requireId(req.placementId)),
  saveSettings: (caller, req) => saveSettings(caller, req),
  deletePlacement: (caller, req) => deletePlacement(caller, requireId(req.placementId), req.confirmName),
  exportLogbook: (caller, req) => exportLogbook(caller, requireId(req.placementId)),
  integrityDrill: (caller, req) => integrityDrill(caller, requireId(req.placementId), req.restore === true),
};

const resolver = new Resolver();

function register<K extends ApiName>(name: K): void {
  const handler: Handler<K> = handlers[name];
  resolver.define(name, async (request: { payload: unknown; context: unknown }): Promise<ApiRes<K>> => {
    const caller = callerFrom(request.context);
    const payload = asRecord(request.payload);
    try {
      return await handler(caller, payload as ApiReq<K>);
    } catch (error) {
      if (error instanceof UserError || mustPropagate(error)) throw error;
      console.error(`Resolver ${name} failed`, error);
      throw new Error("Couldn't load this. Try again.");
    }
  });
}

for (const name of Object.keys(handlers)) register(name as ApiName);

export const handler = resolver.getDefinitions();
