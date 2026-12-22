import { NeedsAuthenticationError, isForgePlatformError } from "@forge/api";

import { computeDays } from "../core/days";
import { weekCount } from "../core/dates";
import { asRecord, asString } from "../core/parse";
import type { Template } from "../core/template";
import type { Day, Placement, Role, Week } from "../core/types";
import type { PlacementSummary } from "../shared/api";
import * as store from "../storage/repos";
import { BUILT_IN_TEMPLATES, findBuiltIn } from "../../templates";

export class UserError extends Error {}

export interface Caller {
  accountId: string;
  siteUrl: string;
}

export function callerFrom(context: unknown): Caller {
  const ctx = asRecord(context);
  const accountId = asString(ctx.accountId);
  if (!accountId) throw new UserError("Sign in to use Avouch.");
  const siteUrl = (asString(ctx.siteUrl) ?? "").replace(/\/$/, "");
  return { accountId, siteUrl };
}

export function requireText(value: unknown, message: string, max = 2000): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text === "") throw new UserError(message);
  if (text.length > max) throw new UserError(`Keep it under ${max} characters.`);
  return text;
}

export function optionalText(value: unknown, max = 2000): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > max) throw new UserError(`Keep it under ${max} characters.`);
  return text;
}

export function requireDate(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new UserError(`${label} needs a date.`);
  return value;
}

export function requireId(value: unknown): string {
  if (typeof value !== "string" || value === "" || value.length > 200) throw new UserError("Couldn't find that.");
  return value;
}

export function roleOn(placement: Placement, accountId: string): Role | null {
  if (placement.traineeAccountId === accountId) return "trainee";
  if (placement.supervisorAccountId === accountId) return "supervisor";
  if (placement.coordinatorAccountId === accountId) return "coordinator";
  return null;
}

export function rolesOn(placement: Placement, accountId: string): Role[] {
  const roles: Role[] = [];
  if (placement.traineeAccountId === accountId) roles.push("trainee");
  if (placement.supervisorAccountId === accountId) roles.push("supervisor");
  if (placement.coordinatorAccountId === accountId) roles.push("coordinator");
  return roles;
}

export async function loadPlacement(id: string): Promise<Placement> {
  const placement = await store.placements.get(id);
  if (!placement) throw new UserError("Couldn't find that placement.");
  return placement;
}

export async function loadWeek(id: string): Promise<Week> {
  const week = await store.weeks.get(id);
  if (!week) throw new UserError("Couldn't find that week.");
  return week;
}

export async function placementFor(caller: Caller, placementId: string, allowed: Role[]): Promise<{ placement: Placement; role: Role }> {
  const placement = await loadPlacement(placementId);
  const role = rolesOn(placement, caller.accountId).find((candidate) => allowed.includes(candidate));
  if (!role) throw new UserError("You don't have a role on this placement.");
  return { placement, role };
}

export async function weekFor(
  caller: Caller,
  weekId: string,
  allowed: Role[],
): Promise<{ week: Week; placement: Placement; role: Role }> {
  const week = await loadWeek(weekId);
  const { placement, role } = await placementFor(caller, week.placementId, allowed);
  if (role !== "trainee" && week.status === "draft" && !week.submittedAt) {
    throw new UserError("This week is still with the trainee.");
  }
  return { week, placement, role };
}

export function summarise(placement: Placement): PlacementSummary {
  return {
    id: placement.id,
    practice: placement.practice,
    traineeAccountId: placement.traineeAccountId,
    traineeName: placement.traineeName,
    supervisorAccountId: placement.supervisorAccountId,
    supervisorName: placement.supervisorName,
    coordinatorAccountId: placement.coordinatorAccountId,
    coordinatorName: placement.coordinatorName,
    templateId: placement.templateId,
    startDate: placement.startDate,
    endDate: placement.endDate,
    timeZone: placement.timeZone,
    workingDays: placement.workingDays,
    confluenceEnabled: placement.confluenceSpaceKey !== null,
    jiraProjectKey: placement.jiraProjectKey,
    confluenceSpaceKey: placement.confluenceSpaceKey,
    department: placement.department,
    trainingYear: placement.trainingYear,
    weekCount: weekCount(placement.startDate, placement.endDate),
  };
}

export function daysOf(week: Week, placement: Placement): Day[] {
  if (week.signedDays) return week.signedDays;
  return computeDays(week.weekStart, placement, week.dayOverrides, week.lines, week.excludedByDay);
}

export async function weeksOf(placementId: string): Promise<Week[]> {
  const rows = await store.weeks.listBy("placementId", placementId);
  return rows.map((row) => row.doc).sort((a, b) => a.weekIndex - b.weekIndex || a.version - b.version);
}

function templateKey(id: string, version: number): string {
  return `${id}@v${version}`;
}

export async function getTemplate(id: string, version?: number): Promise<Template> {
  const builtIn = findBuiltIn(id);
  if (builtIn) return builtIn;
  const stored = version ? await store.templates.get(templateKey(id, version)) : await store.templates.get(id);
  return stored ?? (await store.templates.get(id)) ?? BUILT_IN_TEMPLATES[0] ?? fail("No templates are installed.");
}

export async function putTemplate(template: Template): Promise<void> {
  await store.templates.put(template.id, template);
  await store.templates.put(templateKey(template.id, template.version), template);
}

export async function listCustomTemplates(): Promise<Template[]> {
  const rows = await store.templates.listBy("scope", "site");
  return rows.filter((row) => !row.id.includes("@v")).map((row) => row.doc);
}

function fail(message: string): never {
  throw new Error(message);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function mustPropagate(error: unknown): boolean {
  if (error instanceof NeedsAuthenticationError) return true;
  return error instanceof Error && isForgePlatformError(error);
}
