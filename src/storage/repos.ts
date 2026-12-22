import { randomUUID } from "node:crypto";

import { kvs, WhereConditions } from "@forge/kvs";

import type { Exclusions, Objective, Placement, Proposal, Report, VisitRecord, Week } from "../core/types";
import type { Template } from "../core/template";

interface Row<T> {
  doc: T;
  [index: string]: unknown;
}

export interface Repo<T> {
  get(id: string): Promise<T | undefined>;
  put(id: string, doc: T): Promise<void>;
  create(id: string, doc: T): Promise<boolean>;
  remove(id: string): Promise<void>;
  listBy(index: string, value: string): Promise<{ id: string; doc: T }[]>;
}

function repo<T>(entity: string, indexes: (doc: T) => Record<string, string>): Repo<T> {
  const store = (): ReturnType<typeof kvs.entity<Row<T>>> => kvs.entity<Row<T>>(entity);
  return {
    async get(id) {
      return (await store().get(id))?.doc;
    },
    async put(id, doc) {
      await store().set(id, { ...indexes(doc), doc });
    },
    async create(id, doc) {
      try {
        await store().set(id, { ...indexes(doc), doc }, { keyPolicy: "FAIL_IF_EXISTS" });
        return true;
      } catch (error) {
        if (await store().get(id)) return false;
        throw error;
      }
    },
    async remove(id) {
      await store().delete(id);
    },
    async listBy(index, value) {
      const out: { id: string; doc: T }[] = [];
      let cursor: string | undefined;
      do {
        let query = store().query().index(index).where(WhereConditions.equalTo(value)).limit(100);
        if (cursor) query = query.cursor(cursor);
        const page = await query.getMany();
        for (const result of page.results) out.push({ id: result.key, doc: result.value.doc });
        cursor = page.nextCursor;
      } while (cursor);
      return out;
    },
  };
}

export interface Marker {
  at: string;
}

export interface CodeIndex {
  weekId: string;
  placementId: string;
}

export interface RateCounter {
  count: number;
  windowStart: string;
}

export interface SiteRoles {
  coordinators: string[];
}

export const placements = repo<Placement>("placement", (doc) => ({
  traineeAccountId: doc.traineeAccountId,
  supervisorAccountId: doc.supervisorAccountId,
  coordinatorAccountId: doc.coordinatorAccountId ?? "none",
  kind: doc.practice ? "practice" : "real",
}));

export const weeks = repo<Week>("week", (doc) => ({
  placementId: doc.placementId,
  kind: doc.practice ? "practice" : "real",
  reviewIssueKey: doc.reviewIssueKey ?? "none",
}));

export const objectives = repo<Objective>("objective", (doc) => ({ placementId: doc.placementId }));
export const visits = repo<VisitRecord>("visit", (doc) => ({ placementId: doc.placementId }));
export const proposals = repo<Proposal>("proposal", (doc) => ({ weekId: doc.weekId }));
export const reports = repo<Report>("report", (doc) => ({ placementId: doc.placementId }));
export const exclusions = repo<Exclusions>("exclusion", (doc) => ({ accountId: doc.accountId }));
export const templates = repo<Template>("template", () => ({ scope: "site" }));
export const markers = repo<Marker>("marker", () => ({ scope: "sweep" }));
export const codes = repo<CodeIndex>("code", (doc) => ({ placementId: doc.placementId }));
export const rates = repo<RateCounter>("rate", () => ({ scope: "verify" }));
export const siteRoles = repo<SiteRoles>("siterole", () => ({ scope: "site" }));

export const ENTITY_INDEXES: Record<string, string[]> = {
  placement: ["traineeAccountId", "supervisorAccountId", "coordinatorAccountId", "kind"],
  week: ["placementId", "kind", "reviewIssueKey"],
  objective: ["placementId"],
  visit: ["placementId"],
  proposal: ["weekId"],
  report: ["placementId"],
  exclusion: ["accountId"],
  template: ["scope"],
  marker: ["scope"],
  code: ["placementId"],
  rate: ["scope"],
  siterole: ["scope"],
};

export function newId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}
